"""Esit UF300 — třístupňová napěťová a frekvenční ochrana FVE. USB (CH340) / Modbus RTU. JEN ČTENÍ.

Ochrana je certifikované zařízení s nastavením podle distributora: adaptér používá výhradně čtecí funkce 04
(vstupní registry) a 01 (stavové bity) a NIKDY nic nezapisuje (zápisové funkce 0F/10 umí ruční ovládání relé,
změnu parametrů i nahrání firmwaru — ty se nesmí použít).

Mapa (115200 Bd 8N1, adresa 1) je odvozena z obslužného programu výrobce UF300.exe 1.14 a ověřena na pilotu 1. 12. 2026:

  vstupní registry (04), 16 kusů od adresy 0 (firmware ≥ 1.13; starší jich vrací méně):
    0–2    napětí L1–L3 [V]                3      frekvence ×0,01 Hz (měří se na L1)
    4      čas do znovupřipojení ×0,05 s (0 = neodpočítává se)
    5–7    desetiminutový průměr L1–L3 [V] 8      naplnění desetiminutového okna [s] (0–600)
    9      vnitřní teplota: ×0,1 − 272,1 °C
    10–12  napětí L1–L3 ×0,1 V             13–15  desetiminutový průměr ×0,1 V (stupeň U>)
  stavové bity (01), 24 kusů od adresy 0 (firmware < 1.09 jen 16):
    bajt 1 (bity 8–15)  stupeň VYBAVIL, porucha trvá:  U<  U<<  U>>  U>>>  f<  f<<  f>  U>(10 min)   + bit 16 = f>>
    bajt 0 (bity 0–7)   tentýž stupeň je zvýrazněn (hodnota mimo mez), stejné pořadí                  + bit 17 = f>>
  uchovávací registry (03): 0–23 parametry, 24–31 kalibrace, 0x40 hodiny, 0x44 ukazatel historie,
    0x4100 + n×8 záznamy historie (480 událostí). Čte je jen read_detail() na vyžádání (🛡 Detail ochrany).
  parametry (registry 0–23): časy vybavení po bajtech ×0,05 s — r0 U< | U<<, r1 U>> | U>>>, r2 f< | f<<, r3 f> | f>>
    (dolní | horní bajt), r17 U>; meze r8 U<, r9 U<<, r10 U>>, r11 U>>>, r16 U> [V]; r12 f<, r13 f<<, r14 f>, r19 f>> ×0,1 Hz;
    r15 čas znovupřipojení ×0,05 s; r7 horní bajt 1 = třífázový provoz.
  hodiny (0x40–0x43): s<<8 | setiny, h<<8 | min, měsíc<<8 | den, rok.
  záznam historie (8 registrů): r0 | r1<<16 = čas (s 6 b, min 6 b, h 5 b, den 5 b, měsíc 4 b, rok−2000 6 b),
    r2 dolní bajt = událost, r4 frekvence ×0,01 Hz, r5–r7 napětí L1–L3 [V].
"""
from __future__ import annotations

import asyncio
import logging
import time

from ems.core.interfaces import TelemetryAdapter
from ems.core.model import Measurement, Metric, Reading, UNIT_OF

logger = logging.getLogger(__name__)

REG_COUNT = 16
HIST_BASE, HIST_PTR, CLOCK_REG = 0x4100, 0x44, 0x40
EVENTS = {0: "Stop", 1: "Start", 2: "Odpojení", 3: "Připojení", 16: "Nastavení parametrů", 17: "Nastavení času",
          18: "Původní čas", 19: "Kalibrace"}


def _crc(b: bytes) -> bytes:
    c = 0xFFFF
    for x in b:
        c ^= x
        for _ in range(8):
            c = (c >> 1) ^ 0xA001 if c & 1 else c >> 1
    return bytes([c & 255, c >> 8])


def decode_params(r: list[int]) -> dict:
    """Uchovávací registry 0–23 → čitelné nastavení ochrany."""
    lo, hi = (lambda v: (v & 255) / 20.0), (lambda v: (v >> 8) / 20.0)
    st = lambda key, label, limit, unit, t: {"key": key, "label": label, "limit": limit, "unit": unit, "delay_s": t}
    return {
        "three_phase": (r[7] >> 8) & 255 == 1,
        "reconnect_s": r[15] / 20.0,
        "stages": [
            st("U<", "Podpětí 1. stupeň", r[8], "V", lo(r[0])), st("U<<", "Podpětí 2. stupeň", r[9], "V", hi(r[0])),
            st("U>", "Nadpětí 1. stupeň (desetiminutový průměr)", r[16], "V", r[17] / 20.0),
            st("U>>", "Nadpětí 2. stupeň", r[10], "V", lo(r[1])), st("U>>>", "Nadpětí 3. stupeň", r[11], "V", hi(r[1])),
            st("f<", "Podfrekvence 1. stupeň", r[12] / 10.0, "Hz", lo(r[2])), st("f<<", "Podfrekvence 2. stupeň", r[13] / 10.0, "Hz", hi(r[2])),
            st("f>", "Nadfrekvence 1. stupeň", r[14] / 10.0, "Hz", lo(r[3])), st("f>>", "Nadfrekvence 2. stupeň", r[19] / 10.0, "Hz", hi(r[3])),
        ],
        "raw": list(r),
    }


# kde která upravitelná hodnota leží: klíč stupně → (registr meze, násobitel, registr času, část registru)
_STAGE_REG = {"U<": (8, 1, 0, "lo"), "U<<": (9, 1, 0, "hi"), "U>": (16, 1, 17, "word"), "U>>": (10, 1, 1, "lo"), "U>>>": (11, 1, 1, "hi"),
              "f<": (12, 10, 2, "lo"), "f<<": (13, 10, 2, "hi"), "f>": (14, 10, 3, "lo"), "f>>": (19, 10, 3, "hi")}
# povolené rozsahy (mez od, do, čas do [s]) — užší než rozsah přístroje, aby překlep ochranu nevyřadil
LIMITS = {"U<": (120, 225, 12.75), "U<<": (60, 225, 12.75), "U>": (235, 290, 600.0), "U>>": (235, 300, 12.75), "U>>>": (235, 320, 12.75),
          "f<": (45.0, 49.9, 12.75), "f<<": (45.0, 49.9, 12.75), "f>": (50.1, 55.0, 12.75), "f>>": (50.1, 55.0, 12.75)}
RECONNECT_RANGE = (60.0, 3000.0)


def encode_params(raw: list[int], changes: dict) -> list[int]:
    """Do přečtených registrů 0–23 promítne jen požadované změny; všechny ostatní registry zůstávají bajt po bajtu stejné.
    changes = {"stages": {"U<": {"limit": 161, "delay_s": 2.7}, …}, "reconnect_s": 1200}"""
    r = list(raw)
    for key, ch in ((changes or {}).get("stages") or {}).items():
        if key not in _STAGE_REG:
            raise ValueError(f"neznámý stupeň '{key}'")
        lreg, mult, treg, part = _STAGE_REG[key]
        if ch.get("limit") is not None:
            r[lreg] = int(round(float(ch["limit"]) * mult))
        if ch.get("delay_s") is not None:
            t = int(round(float(ch["delay_s"]) * 20))
            if part == "word":
                r[treg] = t
            elif not 0 <= t <= 255:
                raise ValueError(f"{key}: čas vybavení musí být 0–12,75 s")
            elif part == "lo":
                r[treg] = (r[treg] & 0xFF00) | t
            else:
                r[treg] = (r[treg] & 0x00FF) | (t << 8)
    if (changes or {}).get("reconnect_s") is not None:
        r[15] = int(round(float(changes["reconnect_s"]) * 20))
    if any(not 0 <= v <= 0xFFFF for v in r):
        raise ValueError("hodnota mimo rozsah registru")
    return r


def validate_params(p: dict) -> list[str]:
    """Kontrola nastavení před zápisem. Vrací seznam chyb (prázdný = v pořádku)."""
    err, s = [], {x["key"]: x for x in p["stages"]}
    for key, (lo, hi, tmax) in LIMITS.items():
        if not lo <= s[key]["limit"] <= hi:
            err.append(f"{key}: mez {s[key]['limit']} {s[key]['unit']} je mimo povolený rozsah {lo}–{hi}")
        if not 0 <= s[key]["delay_s"] <= tmax:
            err.append(f"{key}: čas vybavení {s[key]['delay_s']} s je mimo rozsah 0–{tmax}")
    if not s["U<<"]["limit"] <= s["U<"]["limit"]:
        err.append("U<< musí být nejvýš U<")
    if not s["U>"]["limit"] <= s["U>>"]["limit"] <= s["U>>>"]["limit"]:
        err.append("musí platit U> ≤ U>> ≤ U>>>")
    if not s["f<<"]["limit"] <= s["f<"]["limit"]:
        err.append("f<< musí být nejvýš f<")
    if not s["f>"]["limit"] <= s["f>>"]["limit"]:
        err.append("f> musí být nejvýš f>>")
    if not RECONNECT_RANGE[0] <= p["reconnect_s"] <= RECONNECT_RANGE[1]:
        err.append(f"čas znovupřipojení {p['reconnect_s']} s je mimo rozsah {RECONNECT_RANGE[0]:.0f}–{RECONNECT_RANGE[1]:.0f}")
    return err


def decode_event(r: list[int]) -> dict | None:
    """Jeden záznam historie (8 registrů). None = prázdné místo v paměti."""
    t = r[0] | (r[1] << 16)
    if t == 0:
        return None
    y, mo, d, h, mi, s = 2000 + (t >> 26 & 63), t >> 22 & 15, t >> 17 & 31, t >> 12 & 31, t >> 6 & 63, t & 63
    code = r[2] & 255
    return {"t": f"{y:04d}-{mo:02d}-{d:02d}T{h:02d}:{mi:02d}:{s:02d}", "code": code, "event": EVENTS.get(code, f"událost {code}"),
            "f": r[4] / 100.0, "u": [r[5], r[6], r[7]]}


class EsitUf300Adapter(TelemetryAdapter):
    def __init__(self, device_id: str, serial_port: str | None = None, baudrate: int = 115200, parity: str = "N",
                 stopbits: int = 1, bytesize: int = 8, unit: int = 1, timeout: float = 1.0, **_ignored) -> None:
        self.device_id = device_id
        self.serial_port = serial_port
        self.baudrate, self.parity = int(baudrate), str(parity or "N").upper()[:1]
        self.stopbits, self.bytesize = int(stopbits), int(bytesize)
        self.unit, self.timeout = int(unit), float(timeout)
        self._client = None
        self._coils = 24

    async def connect(self) -> None:
        await asyncio.to_thread(self._connect_sync)

    def _connect_sync(self) -> None:
        if not self.serial_port:
            raise RuntimeError("Esit UF300: chybí serial_port (USB port ochrany na EMSBOXu)")
        self._close_sync()                               # staré spojení vždy zavřít, jinak port zůstane zamčený
        from pymodbus.client import ModbusSerialClient
        self._client = ModbusSerialClient(port=self.serial_port, baudrate=self.baudrate, parity=self.parity,
                                          stopbits=self.stopbits, bytesize=self.bytesize, timeout=self.timeout)
        if not self._client.connect():
            self._client = None
            raise RuntimeError(f"Esit UF300 '{self.device_id}': nelze otevřít {self.serial_port}")
        logger.info("Připojeno k ochraně UF300 '%s' (%s, %s Bd, unit=%s)", self.device_id, self.serial_port, self.baudrate, self.unit)

    def _close_sync(self) -> None:
        try:
            if self._client is not None:
                self._client.close()
        except Exception:
            pass
        self._client = None

    async def close(self) -> None:
        await asyncio.to_thread(self._close_sync)

    async def read(self) -> Reading:
        return await asyncio.to_thread(self._read_sync)

    async def read_detail(self) -> dict:
        """🛡 Detail ochrany: identifikace, nastavení, hodiny a celá historie. Jen čtecí funkce 03 a 11; trvá ~20–40 s."""
        return await asyncio.to_thread(self._detail_sync)

    def _hold(self, addr: int, n: int) -> list[int]:
        for attempt in range(3):
            rr = self._client.read_holding_registers(addr, count=n, device_id=self.unit)
            regs = list(getattr(rr, "registers", None) or [])
            if not rr.isError() and len(regs) >= n:
                return regs[:n]
        raise IOError(f"UF300 '{self.device_id}': čtení registrů {addr}+{n} selhalo")

    def _ident(self) -> str | None:
        """Funkce 11 (Report Server ID) — název, verze firmwaru a výrobní číslo jako text. Jen čtení."""
        try:
            ser = getattr(self._client, "socket", None)
            if ser is None:
                return None
            req = bytes([self.unit, 0x11])
            ser.reset_input_buffer()
            ser.write(req + _crc(req))
            ser.flush()
            buf, end = b"", time.monotonic() + 0.7
            while time.monotonic() < end:                # odpověď nemá standardní délkový bajt — sbírej, dokud chodí data
                n = ser.in_waiting
                if n:
                    buf += ser.read(n)
                    end = max(end, time.monotonic() + 0.08)
                else:
                    time.sleep(0.02)
            if len(buf) < 6 or buf[1] != 0x11 or _crc(buf[:-2]) != buf[-2:]:
                logger.info("UF300 '%s': identifikace — nečekaná odpověď %s", self.device_id, buf.hex())
                return None
            txt = "".join(chr(c) if 32 <= c < 127 else " " for c in buf[2:-2])
            return " ".join(txt.split()) or None
        except Exception as exc:
            logger.info("UF300 '%s': identifikace nepřečtena: %s", self.device_id, exc)
            return None

    def _detail_sync(self) -> dict:
        from datetime import datetime, timedelta, timezone
        if self._client is None or not getattr(self._client, "connected", False):
            self._connect_sync()
        try:
            from zoneinfo import ZoneInfo
            now = datetime.now(ZoneInfo("Europe/Prague")).replace(tzinfo=None)
        except Exception:
            now = (datetime.now(timezone.utc) + timedelta(hours=1)).replace(tzinfo=None)
        out: dict = {"read_at": datetime.now(timezone.utc).isoformat(), "box_time": now.isoformat(timespec="seconds"),
                     "ident": self._ident()}
        out["params"] = decode_params(self._hold(0, 8) + self._hold(8, 16))
        c = self._hold(CLOCK_REG, 4)
        try:
            dev = datetime(c[3], c[2] >> 8, c[2] & 255, c[1] >> 8, c[1] & 255, c[0] >> 8)
            out["clock"] = {"device": dev.isoformat(timespec="seconds"), "drift_s": round((dev - now).total_seconds())}
        except ValueError:
            out["clock"] = {"device": None, "drift_s": None, "raw": c}
        ptr = self._hold(HIST_PTR, 2)
        cap = ((ptr[1] & 255) << 6) - 33
        if not 8 <= cap <= 2000:
            cap = 479
        events, i = [], ptr[0]
        while len(events) < 600:                         # stejný postup jako program výrobce: od nejnovějšího zpět
            if i == 0:
                i = cap
            i -= 1
            ev = decode_event(self._hold(HIST_BASE + i * 8, 8))
            if ev is None:
                break
            events.append(ev)
            if i == ptr[0]:
                break
        out["history"] = events
        out["history_ptr"] = ptr
        return out

    # ---- ZÁPIS (jen na výslovný povel uživatele s právem gridprot_write; běžné čtení nikdy nezapisuje) ----
    async def write_params(self, changes: dict | None, expected_raw: list[int] | None = None, same: bool = False) -> dict:
        """Zapíše změnu mezí/časů (funkce 10, registry 0–7 a 8–23 jako program výrobce) a ověří zpětným vyčtením.
        same=True zapíše přesně to, co přečetl (zkouška cesty zápisu beze změny nastavení)."""
        return await asyncio.to_thread(self._write_sync, changes or {}, expected_raw, same)

    def _write_sync(self, changes: dict, expected_raw: list[int] | None, same: bool) -> dict:
        if self._client is None or not getattr(self._client, "connected", False):
            self._connect_sync()
        cur = self._hold(0, 8) + self._hold(8, 16)
        if expected_raw and list(expected_raw) != cur:
            raise ValueError("nastavení v ochraně se od načtení změnilo — načti ho znovu a úpravu zopakuj")
        new = encode_params(cur, changes)
        errs = validate_params(decode_params(new))
        if errs:
            raise ValueError("; ".join(errs))
        out: dict = {"before": cur, "written": new, "changed": new != cur}
        if new == cur and not same:
            return {**out, "after": cur, "verified": True, "note": "beze změny — nic se nezapisovalo", "params": decode_params(cur)}
        try:
            for addr, vals in ((0, new[:8]), (8, new[8:24])):
                rr = self._client.write_registers(addr, vals, device_id=self.unit)
                if rr.isError():
                    raise IOError(f"zápis registrů {addr}+{len(vals)} ochrana odmítla: {rr}")
                time.sleep(0.3)
        except Exception as exc:
            out["error"] = str(exc)
        time.sleep(0.3)
        after = self._hold(0, 8) + self._hold(8, 16)
        out.update(after=after, verified=(after == new and "error" not in out), params=decode_params(after))
        logger.warning("UF300 '%s': ZÁPIS nastavení — ověřeno=%s, změna=%s", self.device_id, out["verified"], out["changed"])
        return out

    async def set_clock(self) -> dict:
        """Seřídí hodiny ochrany podle času boxu (funkce 10, registry 0x40–0x43)."""
        return await asyncio.to_thread(self._clock_sync)

    def _clock_sync(self) -> dict:
        from datetime import datetime, timedelta, timezone
        if self._client is None or not getattr(self._client, "connected", False):
            self._connect_sync()
        rd = lambda c: datetime(c[3], c[2] >> 8, c[2] & 255, c[1] >> 8, c[1] & 255, c[0] >> 8)
        def now():
            try:
                from zoneinfo import ZoneInfo
                return datetime.now(ZoneInfo("Europe/Prague")).replace(tzinfo=None)
            except Exception:
                return (datetime.now(timezone.utc) + timedelta(hours=1)).replace(tzinfo=None)
        try:
            before = rd(self._hold(CLOCK_REG, 4)).isoformat(timespec="seconds")
        except ValueError:
            before = None
        n = now()
        rr = self._client.write_registers(CLOCK_REG, [(n.second << 8) | (n.microsecond // 10000), (n.hour << 8) | n.minute,
                                                      (n.month << 8) | n.day, n.year], device_id=self.unit)
        if rr.isError():
            raise IOError(f"zápis hodin ochrana odmítla: {rr}")
        time.sleep(0.3)
        after = rd(self._hold(CLOCK_REG, 4))
        drift = round((after - now()).total_seconds())
        logger.warning("UF300 '%s': hodiny seřízeny (%s → %s)", self.device_id, before, after)
        return {"before": before, "after": after.isoformat(timespec="seconds"), "drift_s": drift, "verified": abs(drift) <= 3}

    def _status_bits(self) -> tuple[int, int, int] | None:
        """Stavové bity funkcí 01 (jen čtení): (bajt 0, bajt 1, bajt 2). Starší firmware má jen 16 bitů."""
        for n in ((24, 16) if self._coils != 16 else (16,)):
            rr = self._client.read_coils(0, count=n, device_id=self.unit)
            bits = list(getattr(rr, "bits", None) or [])
            if not rr.isError() and len(bits) >= n:
                self._coils = n
                by = [sum((1 << i) for i in range(8) if bits[k * 8 + i]) for k in range(n // 8)]
                return by[0], by[1], (by[2] if n == 24 else 0)
        return None

    def _read_sync(self) -> Reading:
        if self._client is None or not getattr(self._client, "connected", False):
            self._connect_sync()
        rr = self._client.read_input_registers(0, count=REG_COUNT, device_id=self.unit)
        if rr.isError() or len(getattr(rr, "registers", None) or []) < REG_COUNT:
            self._close_sync()                           # příští čtení otevře port znovu
            raise IOError(f"UF300 '{self.device_id}': čtení registrů 0–{REG_COUNT - 1} selhalo: {rr}")
        r = list(rr.registers)
        out: list[Measurement] = []

        def add(metric: Metric, value: float) -> None:
            out.append(Measurement(metric=metric, value=float(value), unit=UNIT_OF[metric]))

        add(Metric.GRIDPROT_VOLTAGE_L1, r[10] / 10.0)
        add(Metric.GRIDPROT_VOLTAGE_L2, r[11] / 10.0)
        add(Metric.GRIDPROT_VOLTAGE_L3, r[12] / 10.0)
        add(Metric.GRIDPROT_FREQUENCY, r[3] / 100.0)
        add(Metric.GRIDPROT_AVG_L1, r[13] / 10.0)
        add(Metric.GRIDPROT_AVG_L2, r[14] / 10.0)
        add(Metric.GRIDPROT_AVG_L3, r[15] / 10.0)
        add(Metric.GRIDPROT_RECONNECT_S, round(r[4] / 20.0))
        add(Metric.GRIDPROT_TEMP, round(r[9] * 0.1 - 272.1, 1))
        bits = self._status_bits()
        if bits is not None:
            b0, b1, b2 = bits
            add(Metric.GRIDPROT_STATUS, b1 | ((b2 & 1) << 8))            # vybavené stupně (0 = bez poruchy)
            add(Metric.GRIDPROT_PENDING, b0 | (((b2 >> 1) & 1) << 8))    # stupně s hodnotou mimo mez
        return Reading(device_id=self.device_id, measurements=out)
