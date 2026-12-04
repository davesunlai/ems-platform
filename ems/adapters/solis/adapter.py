"""Adaptér pro Solis S6-EH3P50K-H (třífázový HV hybrid) přes Modbus TCP.

Vzorováno 1:1 na `GoodweAdapter` — vrací PŘESNĚ STEJNÁ kanonická pole
telemetrie i znaménkové konvence (viz ems.core.model):

  PV_POWER       >= 0
  BATTERY_POWER  + = nabíjení,  − = vybíjení
  GRID_POWER     + = odběr ze sítě (import),  − = dodávka do sítě (export)

Read-only (monitoring). Holding registry (ovládání 0x03/0x06) jsou zatím
mimo rozsah — řešíme později jako samostatný zápisový modul.

Transport: čistý Modbus TCP (ne Solarman V5), lib `pymodbus` >= 3.13.
POZOR API pymodbus 3.13: read_input_registers(addr, *, count=N, device_id=U)
— count i device_id jsou keyword-only, starší `slave=` už neexistuje.
"""
from __future__ import annotations

import asyncio
import logging

from ems.core.model import DeviceType, Measurement, Metric, Reading, UNIT_OF, utcnow
from .mapping import (
    BATTERY_PACKS, BLOCK_BAT1, BLOCK_BAT2, BLOCK_GRID, BLOCK_SYS1, BLOCK_SYS2, BLOCK_STATE,
    CTRL_FORCE, CTRL_FORCE_POWER, CTRL_FORCE_DISCHARGE_POWER, CTRL_WORK_MODE,
    CTRL_CHARGE_CURRENT_LIMIT, CTRL_DISCHARGE_CURRENT_LIMIT,
    CTRL_SOC_BACKUP, CTRL_SOC_FORCE,
    REG_ENERGY_TODAY, REG_ENERGY_TOTAL, REG_GRID_METER,
    REG_GRID_V_L1, REG_GRID_V_L2, REG_GRID_V_L3, REG_INV_TEMP, REG_INV_AC_POWER, REG_HOUSE_LOAD, REG_BAT_POWER_INV, REG_INV_I_L1, REG_INV_I_L2, REG_INV_I_L3, REG_PV_POWER, REG_MPPT,
    BLOCK_BMS, BMS_BASE, BMS_OFF, REG_BACKUP_LOAD, BLOCK_METER, REG_METER, REG_METER_FREQ,
    REG_E_BAT_CHARGE_TOTAL, REG_E_BAT_CHARGE_TODAY, REG_E_BAT_DISCHARGE_TOTAL, REG_E_BAT_DISCHARGE_TODAY,
    REG_E_IMPORT_TOTAL, REG_E_IMPORT_TODAY, REG_E_EXPORT_TOTAL, REG_E_EXPORT_TODAY, REG_E_LOAD_TOTAL, REG_E_LOAD_TODAY,
)

logger = logging.getLogger(__name__)


def _decode(regs: list[int], rtype: str, scale: float) -> float:
    """Dekóduje surové registry podle typu (U16/S16/U32/S32) a měřítka."""
    if rtype == "u16":
        v = regs[0]
    elif rtype == "s16":
        v = regs[0] - 0x10000 if regs[0] >= 0x8000 else regs[0]
    elif rtype == "u32":
        v = (regs[0] << 16) | regs[1]
    elif rtype == "s32":
        v = (regs[0] << 16) | regs[1]
        if v >= 0x80000000:
            v -= 0x100000000
    else:
        raise ValueError(f"Neznámý typ registru: {rtype}")
    return v * scale


def _battery_power(volt, curr, direction):
    """Výkon baterie se znaménkem EMS: + nabíjení / − vybíjení.

    Pozor: registr proudu 33134 na tomhle modelu vrací MAGNITUDU (vždy kladnou),
    takže znaménko se musí vzít ze směrového registru 33135 (0 = nabíjení, 1 = vybíjení).
    Když směr není k dispozici, použij znaménko proudu (fallback pro pack bez směr. registru).
    """
    if volt is None or curr is None:
        return None
    if direction is not None:
        return -abs(volt * curr) if int(round(direction)) == 1 else abs(volt * curr)
    return volt * curr


class SolisAdapter:
    def __init__(
        self,
        device_id: str,
        host: str = "",
        port: int = 502,
        unit: int = 1,
        device_type: str = "storage",
        battery_pack: int = 1,
        battery_packs="auto",
        timeout: float = 3.0,
        serial_port: str | None = None,     # RS485 (Modbus RTU): /dev/serial/by-id/... — má přednost před TCP
        baudrate: int = 9600,
        parity: str = "N",
        stopbits: int = 1,
        bytesize: int = 8,
        bms_swap: bool = False,              # otočí přiřazení BMS bloků A/B ↔ baterie 1/2
        **_ignored,
    ) -> None:
        self.bms_swap = bool(bms_swap)
        self.device_id = device_id
        self.host = host
        self.port = int(port)
        self.serial_port = serial_port
        self.baudrate, self.parity = int(baudrate), str(parity or "N").upper()[:1]
        self.stopbits, self.bytesize = int(stopbits), int(bytesize)
        self.unit = int(unit)            # Modbus device_id / unit (jedno spojení čte vše)
        self.device_type = str(device_type)
        self.battery_pack = int(battery_pack)
        self.battery_packs = battery_packs   # hybrid: "auto" | 1 | 2 (počet packů)
        self.timeout = float(timeout)
        self._client = None

    # --- spojení ---
    async def connect(self) -> None:
        await asyncio.to_thread(self._connect_sync)

    def _connect_sync(self) -> None:
        if self.serial_port:
            # RS485 přímo do COM portu střídače — obchází LAN stick (jediný master na sběrnici!)
            from pymodbus.client import ModbusSerialClient
            self._client = ModbusSerialClient(port=self.serial_port, baudrate=self.baudrate,
                                              parity=self.parity, stopbits=self.stopbits,
                                              bytesize=self.bytesize, timeout=self.timeout)
            if not self._client.connect():
                raise RuntimeError(f"Nelze otevřít sériový port {self.serial_port}")
            logger.info("Připojeno k Solis '%s' přes RS485 %s (%s %s%s%s, unit=%s)",
                        self.device_id, self.serial_port, self.baudrate,
                        self.bytesize, self.parity, self.stopbits, self.unit)
            return
        from pymodbus.client import ModbusTcpClient  # lazy: jen pokud se solis použije

        self._client = ModbusTcpClient(self.host, port=self.port, timeout=self.timeout)
        if not self._client.connect():
            raise RuntimeError(f"Nelze se připojit k Solis {self.host}:{self.port}")
        logger.info(
            "Připojeno k Solis '%s' na %s:%s (unit=%s, typ=%s, pack=%s)",
            self.device_id, self.host, self.port, self.unit, self.device_type, self.battery_pack,
        )

    def _reconnect(self) -> None:
        try:
            if self._client is not None:
                self._client.close()
        except Exception:
            pass
        self._connect_sync()

    # --- čtení ---
    def _read_reg(self, spec: tuple, _retry: bool = True) -> float:
        addr, rtype, scale = spec
        count = 2 if rtype in ("u32", "s32") else 1
        try:
            rr = self._client.read_input_registers(addr, count=count, device_id=self.unit)
        except Exception:
            # výjimka = socket nejspíš spadl (často po předchozím nevalidním čtení
            # tentýž cyklus). Reconnectni a zkus JEN tento registr ještě jednou,
            # ať jeden vadný registr neotráví čtení ostatních (hybrid, pack 2…).
            if _retry:
                self._reconnect()
                return self._read_reg(spec, _retry=False)
            raise
        if rr.isError() or not getattr(rr, "registers", None):
            # chybová ODPOVĚĎ (např. illegal address) — socket je v pořádku,
            # další registry půjdou číst dál; jen tento přeskočíme.
            raise IOError(f"čtení registru {addr} selhalo: {rr}")
        return _decode(rr.registers, rtype, scale)

    def _read_block(self, start: int, count: int, _retry: bool = True) -> list:
        """Přečte souvislý blok registrů (1 dotaz). Reconnect+retry na výjimku."""
        try:
            rr = self._client.read_input_registers(start, count=count, device_id=self.unit)
        except Exception:
            if _retry:
                self._reconnect()
                return self._read_block(start, count, _retry=False)
            raise
        if rr.isError() or not getattr(rr, "registers", None):
            raise IOError(f"blok {start}+{count} selhal: {rr}")
        return rr.registers

    # --- ZÁPIS (řízení) — FC06 zápis, FC03 read-back. ---
    # Vše ověřuje zpětným čtením; scale/sémantiku řídicích registrů u 3f modelu
    # je nutné předem ověřit write-probem (brief §11).
    def _write_reg(self, addr: int, value: int, _retry: bool = True) -> None:
        try:
            rr = self._client.write_register(addr, int(value), device_id=self.unit)
        except Exception:
            if _retry:
                self._reconnect()
                return self._write_reg(addr, value, _retry=False)
            raise
        if rr.isError():
            raise IOError(f"zápis registru {addr}={value} selhal: {rr}")

    def _read_holding(self, addr: int, count: int = 1, _retry: bool = True) -> list:
        try:
            rr = self._client.read_holding_registers(addr, count=count, device_id=self.unit)
        except Exception:
            if _retry:
                self._reconnect()
                return self._read_holding(addr, count, _retry=False)
            raise
        if rr.isError() or not getattr(rr, "registers", None):
            raise IOError(f"čtení holding {addr} selhalo: {rr}")
        return rr.registers

    async def write_holding(self, addr: int, value: int, verify: bool = True) -> dict:
        """Zapíše jeden holding registr a (default) ověří zpětným čtením.

        Vrací {addr, written, readback, ok}. `ok` je best-effort — některé
        registry hodnotu transformují/ořežou, takže readback != written nemusí
        nutně znamenat chybu.
        """
        def _run() -> dict:
            if self._client is None or not getattr(self._client, "connected", False):
                self._connect_sync()
            self._write_reg(addr, int(value))
            out = {"addr": int(addr), "written": int(value), "ok": True}
            if verify:
                got = self._read_holding(addr, 1)[0]
                out["readback"] = got
                out["ok"] = (got == int(value))
            logger.info("Solis '%s' zápis holding %s=%s -> %s", self.device_id, addr, value, out)
            return out
        return await asyncio.to_thread(_run)

    async def read_holding(self, addr: int, count: int = 1) -> list:
        """Přečte aktuální hodnoty holding registrů (pro ověření / UI stav)."""
        def _run() -> list:
            if self._client is None or not getattr(self._client, "connected", False):
                self._connect_sync()
            return self._read_holding(addr, count)
        return await asyncio.to_thread(_run)

    async def read_input(self, addr: int, count: int = 1) -> list:
        """Přečte input registry (33xxx: stavy, alarmy, BMS limity) — diagnostický
        „mikroskop": diff bloků mezi zdravým a škrceným stavem odhalí interní limiter."""
        def _run() -> list:
            if self._client is None or not getattr(self._client, "connected", False):
                self._connect_sync()
            r = self._client.read_input_registers(addr, count=count, device_id=self.unit)
            if r.isError():
                raise RuntimeError(f"read_input {addr}+{count}: {r}")
            return list(r.registers)
        return await asyncio.to_thread(_run)

    async def set_force(self, mode: int, power: int | None = None) -> dict:
        """Hlavní řídicí páka: 0 = off, 1 = nucené nabíjení, 2 = nucené vybíjení.

        Výkon (10 W/jednotka) jde do SPRÁVNÉHO registru podle směru:
        nabíjení → 43136, vybíjení → 43129. Zapisuje se PŘED přepnutím módu.
        """
        if int(mode) not in (0, 1, 2):
            raise ValueError("force mode musí být 0 (off), 1 (charge) nebo 2 (discharge)")
        res = {}
        if power is not None and int(mode) in (1, 2):
            reg = CTRL_FORCE_POWER if int(mode) == 1 else CTRL_FORCE_DISCHARGE_POWER
            res["power"] = await self.write_holding(reg, int(power))
        res["force"] = await self.write_holding(CTRL_FORCE, int(mode))
        # ÚKLID (brief PLANNER-GRIDCHARGE-FIX §3.1): výkonové registry nesmí viset —
        # stop nuluje OBA (43129 i 43136); start force nuluje protisměrný. Reziduum
        # 43136=734 po stopu způsobilo tiché ~1kW nabíjení ze sítě (6. 9., hypotéza D).
        if int(mode) == 0:
            res["clear_discharge_power"] = await self.write_holding(CTRL_FORCE_DISCHARGE_POWER, 0)
            res["clear_charge_power"] = await self.write_holding(CTRL_FORCE_POWER, 0)
        elif int(mode) == 1:
            res["clear_discharge_power"] = await self.write_holding(CTRL_FORCE_DISCHARGE_POWER, 0)
        elif int(mode) == 2:
            res["clear_charge_power"] = await self.write_holding(CTRL_FORCE_POWER, 0)
        return res

    async def poke_force(self, mode: int) -> dict:
        """Deadman keepalive — jen přepíše 43135 (po ~5 min se sám nuluje)."""
        return await self.write_holding(CTRL_FORCE, int(mode), verify=False)

    async def set_work_mode(self, word: int) -> dict:
        """Nastaví pracovní režim (CTRL_WORK_MODE, bitfield; 0x21 = Self-Use)."""
        return await self.write_holding(CTRL_WORK_MODE, int(word))

    async def set_charge_current(self, amps: float) -> dict:
        """Limit nabíjecího proudu (A) — registr je v 0.1 A."""
        return await self.write_holding(CTRL_CHARGE_CURRENT_LIMIT, int(round(float(amps) * 10)))

    async def set_discharge_current(self, amps: float) -> dict:
        """Limit vybíjecího proudu (A) — registr je v 0.1 A."""
        return await self.write_holding(CTRL_DISCHARGE_CURRENT_LIMIT, int(round(float(amps) * 10)))

    async def set_soc_backup(self, pct: float) -> dict:
        """Záložní SoC práh (%) — pod ním měnič nevybíjí."""
        return await self.write_holding(CTRL_SOC_BACKUP, int(round(float(pct))))

    async def set_soc_force(self, pct: float) -> dict:
        """Force SoC práh (%)."""
        return await self.write_holding(CTRL_SOC_FORCE, int(round(float(pct))))

    async def read_controls(self) -> dict:
        """Načte aktuální stav všech řídicích registrů (pro UI / ověření)."""
        from .mapping import CONTROL_REGISTERS

        def _run() -> dict:
            if self._client is None or not getattr(self._client, "connected", False):
                self._connect_sync()
            out = {}
            for _label, addr in CONTROL_REGISTERS:
                try:
                    out[str(addr)] = self._read_holding(addr, 1)[0]
                except Exception:
                    out[str(addr)] = None
            return out
        return await asyncio.to_thread(_run)

    def _load(self, blocks: list) -> dict:
        """Načte zadané bloky do mapy {adresa: u16}.

        Když blok selže (např. měnič odmítne rozsah kvůli neimplementovanému
        registru), rozdělí ho na půlky a zkusí znovu — takže jeden vadný
        registr neshodí celý blok, ale za normálu jede 1 dotaz na blok.
        """
        if self._client is None or not getattr(self._client, "connected", False):
            self._connect_sync()
        cache: dict = {}

        def read_range(start: int, count: int) -> None:
            if count <= 0:
                return
            try:
                regs = self._read_block(start, count)
                for i, v in enumerate(regs):
                    cache[start + i] = v
            except Exception as exc:
                if count == 1:
                    logger.debug("Solis '%s' reg %s nepřečten: %s", self.device_id, start, exc)
                    return
                half = count // 2
                read_range(start, half)
                read_range(start + half, count - half)

        for start, count in blocks:
            read_range(start, count)
        return cache

    @staticmethod
    def _dec(cache: dict, spec: tuple):
        """Dekóduje veličinu z cache; None pokud registry v cache nejsou."""
        addr, rtype, scale = spec
        if rtype in ("u32", "s32"):
            if addr not in cache or addr + 1 not in cache:
                return None
            return _decode([cache[addr], cache[addr + 1]], rtype, scale)
        if addr not in cache:
            return None
        return _decode([cache[addr]], rtype, scale)

    async def read(self) -> Reading:
        return await asyncio.to_thread(self._read_sync)

    async def read_state(self) -> Reading:
        """Hlídání provozního stavu (v1.10.10): 1 dotaz na stavový blok, jen 33121 — volá se à pár sekund,
        ukládá se při změně. Zachytí i krátké řízené vypnutí měniče (22 s 21. 11.), které 30s cyklus mine."""
        return await asyncio.to_thread(self._read_state_sync)

    def _read_state_sync(self) -> Reading:
        from .mapping import REG_OP_STATUS
        cache = self._load([BLOCK_STATE])
        v = self._dec(cache, REG_OP_STATUS)
        out = [Measurement(metric=Metric.INVERTER_OP_STATUS, value=float(v), unit="")] if v is not None else []
        return Reading(device_id=self.device_id, measurements=out)

    async def read_fast(self) -> Reading:
        """Rychlé čtení (v1.10.7): jen síť/měnič, stav+fault slova, zátěže — 3 dotazy, pro 1s vzorkování v okně."""
        return await asyncio.to_thread(self._read_fast_sync)

    # --- Surový záznam registrů (v1.15.4, diagnostika pro servis výrobce): jen čtení, funkce 04 ---
    # sken 4. 12. 2026: odpovídá celý rozsah 33000–33999; kandidáti na napětí zálohy (33137, 33153, 33155, 33157) leží do 33299
    DUMP_BLOCKS = [(33000, 100), (33100, 100), (33200, 100)]

    async def read_dump(self) -> dict:
        """{adresa: hodnota u16} pro DUMP_BLOCKS. Blok, který měnič dvakrát po sobě odmítne, se dál nečte."""
        return await asyncio.to_thread(self._read_dump_sync)

    def _read_dump_sync(self) -> dict:
        if self._client is None or not getattr(self._client, "connected", False):
            self._connect_sync()
        bad = self.__dict__.setdefault("_dump_bad", {})
        out: dict = {}
        for start, count in self.DUMP_BLOCKS:
            if bad.get(start, 0) >= 2:
                continue
            try:
                rr = self._client.read_input_registers(start, count=count, device_id=self.unit)
                regs = None if rr.isError() else getattr(rr, "registers", None)
            except Exception:
                regs = None
            if not regs or len(regs) < count:
                bad[start] = bad.get(start, 0) + 1
                continue
            bad[start] = 0
            for i, v in enumerate(regs[:count]):
                out[start + i] = int(v)
        return out

    def _read_fast_sync(self) -> Reading:
        from .mapping import BLOCKS_FAST, FAULT_REGS, REG_INV_FREQ, STATE_WORD
        cache = self._load(BLOCKS_FAST)
        out: list[Measurement] = []

        def add(metric: Metric, value) -> None:
            if value is not None:
                out.append(Measurement(metric=metric, value=float(value), unit=UNIT_OF[metric]))

        g = self._dec(cache, REG_GRID_METER)
        add(Metric.GRID_POWER, -g if g is not None else None)
        add(Metric.GRID_VOLTAGE_L1, self._dec(cache, REG_GRID_V_L1))
        add(Metric.GRID_VOLTAGE_L2, self._dec(cache, REG_GRID_V_L2))
        add(Metric.GRID_VOLTAGE_L3, self._dec(cache, REG_GRID_V_L3))
        add(Metric.INVERTER_CURRENT_L1, self._dec(cache, REG_INV_I_L1))
        add(Metric.INVERTER_CURRENT_L2, self._dec(cache, REG_INV_I_L2))
        add(Metric.INVERTER_CURRENT_L3, self._dec(cache, REG_INV_I_L3))
        add(Metric.INVERTER_AC_POWER, self._dec(cache, REG_INV_AC_POWER))
        add(Metric.FREQUENCY, self._dec(cache, REG_INV_FREQ))
        add(Metric.HOUSE_LOAD_INV, self._dec(cache, REG_HOUSE_LOAD))
        add(Metric.BACKUP_LOAD_POWER, self._dec(cache, REG_BACKUP_LOAD))
        add(Metric.BATTERY_POWER_INV, self._dec(cache, REG_BAT_POWER_INV))
        add(Metric.INVERTER_STATE, self._dec(cache, STATE_WORD))
        faults = [self._dec(cache, (r, "u16", 1.0)) for r in FAULT_REGS]
        for n, f in enumerate(faults, start=1):
            add(Metric(f"inverter_fault_w{n}"), f)
        add(Metric.INVERTER_OP_STATUS, faults[5])
        if any(f is not None for f in faults):
            add(Metric.INVERTER_FAULT, next((f for f in faults if f), 0))
        return Reading(device_id=self.device_id, measurements=out)

    def _read_sync(self) -> Reading:
        dtype = self.device_type

        # vyber bloky podle typu zařízení (méně dotazů = šetrnější k měniči)
        blocks = []
        if dtype in (DeviceType.GENERATION.value, DeviceType.HYBRID.value):
            blocks += [BLOCK_SYS1, BLOCK_SYS2, BLOCK_GRID]
        if dtype == DeviceType.GRID_POINT.value:
            blocks += [BLOCK_GRID]
        if dtype == DeviceType.STORAGE.value:
            blocks += [BLOCK_BAT1 if self.battery_pack != 2 else BLOCK_BAT2]
        if dtype == DeviceType.HYBRID.value:
            blocks += [BLOCK_BAT1, BLOCK_BAT2, BLOCK_BMS, BLOCK_METER]
        blocks += [BLOCK_STATE]
        cache = self._load(blocks)

        measurements: list[Measurement] = []

        def add(metric: Metric, value) -> None:
            if value is not None:
                measurements.append(Measurement(metric=metric, value=float(value), unit=UNIT_OF[metric]))

        def add_system() -> None:
            add(Metric.PV_POWER, self._dec(cache, REG_PV_POWER))
            add(Metric.ENERGY_PV_TOTAL, self._dec(cache, REG_ENERGY_TOTAL))
            add(Metric.ENERGY_TODAY, self._dec(cache, REG_ENERGY_TODAY))
            g = self._dec(cache, REG_GRID_METER)
            add(Metric.GRID_POWER, -g if g is not None else None)   # Solis +export -> EMS +import
            add(Metric.GRID_VOLTAGE_L1, self._dec(cache, REG_GRID_V_L1))
            add(Metric.GRID_VOLTAGE_L2, self._dec(cache, REG_GRID_V_L2))
            add(Metric.GRID_VOLTAGE_L3, self._dec(cache, REG_GRID_V_L3))
            add(Metric.TEMPERATURE, self._dec(cache, REG_INV_TEMP))  # teplota měniče
            # křížové kontroly z už načtených bloků (audit: měřeno vs dopočteno)
            add(Metric.INVERTER_AC_POWER, self._dec(cache, REG_INV_AC_POWER))
            add(Metric.INVERTER_CURRENT_L1, self._dec(cache, REG_INV_I_L1))
            add(Metric.INVERTER_CURRENT_L2, self._dec(cache, REG_INV_I_L2))
            add(Metric.INVERTER_CURRENT_L3, self._dec(cache, REG_INV_I_L3))
            add(Metric.HOUSE_LOAD_INV, self._dec(cache, REG_HOUSE_LOAD))
            add(Metric.BATTERY_POWER_INV, self._dec(cache, REG_BAT_POWER_INV))
            # 🔬 MPPT 1–4 (zdarma z bloku SYS1; uložení gatuje server dle mppt_diag_until)
            for n, (rv, ri) in REG_MPPT.items():
                v, i = self._dec(cache, rv), self._dec(cache, ri)
                add(Metric(f"pv_voltage_{n}"), v)
                add(Metric(f"pv_current_{n}"), i)
                if v is not None and i is not None:
                    add(Metric(f"pv_power_{n}"), round(v * i, 1))

        def pack_fields(pid: int) -> dict:
            return {f: self._dec(cache, spec) for f, spec in (BATTERY_PACKS.get(pid) or {}).items()}

        if dtype == DeviceType.GENERATION.value:
            add_system()

        elif dtype == DeviceType.STORAGE.value:
            d = pack_fields(self.battery_pack)
            add(Metric.BATTERY_SOC, d.get("soc"))
            add(Metric.VOLTAGE, d.get("voltage"))
            add(Metric.CURRENT, d.get("current"))
            if d.get("voltage") is not None and d.get("current") is not None:
                add(Metric.BATTERY_POWER, _battery_power(d["voltage"], d["current"], d.get("direction")))

        elif dtype == DeviceType.GRID_POINT.value:
            g = self._dec(cache, REG_GRID_METER)
            add(Metric.GRID_POWER, -g if g is not None else None)

        elif dtype == DeviceType.HYBRID.value:
            add_system()
            soc_m = {1: Metric.BATTERY_SOC_1, 2: Metric.BATTERY_SOC_2}
            volt_m = {1: Metric.BATTERY_VOLTAGE_1, 2: Metric.BATTERY_VOLTAGE_2}
            curr_m = {1: Metric.BATTERY_CURRENT_1, 2: Metric.BATTERY_CURRENT_2}
            pow_m = {1: Metric.BATTERY_POWER_1, 2: Metric.BATTERY_POWER_2}
            soh_m = {1: Metric.BATTERY_SOH_1, 2: Metric.BATTERY_SOH_2}
            temp_m = {1: Metric.BATTERY_TEMP_1, 2: Metric.BATTERY_TEMP_2}
            explicit = str(self.battery_packs).isdigit()
            candidates = ([p for p in range(1, int(self.battery_packs) + 1) if p in BATTERY_PACKS]
                          if explicit else list(BATTERY_PACKS))   # "auto" -> zkus všechny
            # Směr je PER-PACK (33135 pro B1, 34291 pro B2)! Dřívější předpoklad „směr B1
            # platí pro celou baterii" lhal při asymetrii packů (B1 v klidu drží směr 0=nabíjí,
            # zatímco B2 vybíjí) — projevilo se 3.9.2026 večer: schéma hlásilo „nabíjí 4,3 kW"
            # u reálně vybíjející baterie. Fallback na směr druhého packu jen když vlastní chybí.
            socs, powers = [], []
            for pid in candidates:
                d = pack_fields(pid)
                soc = d.get("soc")
                if soc is None or (not explicit and not (0 < soc <= 100)):
                    continue   # auto: pack bez platného SOC fyzicky není
                add(soc_m[pid], soc)
                socs.append(soc)
                volt, curr = d.get("voltage"), d.get("current")
                add(volt_m[pid], volt)
                add(curr_m[pid], curr)
                if volt is not None and curr is not None:
                    own_dir = d.get("direction")
                    if own_dir is None:
                        own_dir = pack_fields(1 if pid == 2 else 2).get("direction")
                    p = _battery_power(volt, curr, own_dir)
                    add(pow_m[pid], p)
                    powers.append(p)
                add(soh_m[pid], d.get("soh"))
                add(temp_m[pid], d.get("temp"))
                # 🔋 BMS články packu (blok 34345/34370). Značka 0xAA55 je JEN před blokem A
                # (34345) — blok B začíná 34370 = 0 (sken 16. 10.), proto platnost = Umin > 0.
                base = BMS_BASE.get((3 - pid) if self.bms_swap else pid)
                if base is not None and (cache.get(base + 3) or 0) > 0:
                    for key, (off, scale) in BMS_OFF.items():
                        raw = cache.get(base + off)
                        if raw is not None:
                            add(Metric(f"battery_{key}_{pid}"), round(raw * scale, 3))
            # zálohovaný výstup (backup/EPS): jen výkon 33148; U/I po fázích z 33153–33158 byly špatně (viz mapping) → nepublikují se
            add(Metric.BACKUP_LOAD_POWER, self._dec(cache, REG_BACKUP_LOAD))
            # ⚡ elektroměr (CT) po fázích — blok 33251..33282
            for n, spec in REG_METER.items():
                add(Metric(f"meter_voltage_l{n}"), self._dec(cache, spec["v"]))
                add(Metric(f"meter_current_l{n}"), self._dec(cache, spec["i"]))
                add(Metric(f"meter_power_l{n}"), self._dec(cache, spec["p"]))
                add(Metric(f"meter_apparent_l{n}"), self._dec(cache, spec["s"]))
            add(Metric.METER_FREQUENCY, self._dec(cache, REG_METER_FREQ))
            # energetické čítače měniče (33161–33180, v bloku BAT1 zdarma)
            for metric, spec in ((Metric.ENERGY_BAT_CHARGE_TOTAL, REG_E_BAT_CHARGE_TOTAL), (Metric.ENERGY_BAT_CHARGE_TODAY, REG_E_BAT_CHARGE_TODAY),
                                 (Metric.ENERGY_BAT_DISCHARGE_TOTAL, REG_E_BAT_DISCHARGE_TOTAL), (Metric.ENERGY_BAT_DISCHARGE_TODAY, REG_E_BAT_DISCHARGE_TODAY),
                                 (Metric.ENERGY_IMPORT_TOTAL, REG_E_IMPORT_TOTAL), (Metric.ENERGY_IMPORT_TODAY, REG_E_IMPORT_TODAY),
                                 (Metric.ENERGY_EXPORT_TOTAL, REG_E_EXPORT_TOTAL), (Metric.ENERGY_EXPORT_TODAY, REG_E_EXPORT_TODAY),
                                 (Metric.ENERGY_LOAD_TOTAL, REG_E_LOAD_TOTAL), (Metric.ENERGY_LOAD_TODAY, REG_E_LOAD_TODAY)):
                add(metric, self._dec(cache, spec))
            if socs:
                add(Metric.BATTERY_SOC, sum(socs) / len(socs))   # průměr (pro souhrn)
            # --- stav/chyby měniče (diagnostika, vyšetřování 6.–7. 9.) ---
            from .mapping import STATE_WORD, FAULT_REGS
            st_word = self._dec(cache, STATE_WORD)
            if st_word is not None:
                add(Metric.INVERTER_STATE, st_word)
                if int(st_word) == 4121:
                    self._state_warn(st_word)
            faults = [int(self._dec(cache, (r, "u16", 1.0)) or 0) for r in FAULT_REGS]
            first_fault = next((f for f in faults if f), 0)
            add(Metric.INVERTER_FAULT, first_fault)
            add(Metric.INVERTER_OP_STATUS, self._dec(cache, (33121, "u16", 1.0)))
            if first_fault:
                logger.warning("Solis '%s': FAULT registry 33116+: %s", self.device_id, faults)
            if powers:
                tot_p = sum(powers)
                add(Metric.BATTERY_POWER, tot_p)                 # součet (pro graf/souhrn)
                # Sanity guard: znaménko výkonu vs. trend SoC. Kdyby zase nějaký směrový
                # registr lhal, ať to není potichu — jen warning, žádné tiché otáčení.
                if socs:
                    self._soc_guard(sum(socs) / len(socs), tot_p)
            # LOAD_POWER / BACKUP: registry pro 3f model zatím nepotvrzené (brief §9).

        return Reading(device_id=self.device_id, timestamp=utcnow(), measurements=measurements)

    def _state_warn(self, word) -> None:
        import time as _t
        now = _t.monotonic()
        if now - getattr(self, "_state_warn_ts", -1e9) > 600:
            self._state_warn_ts = now
            logger.warning("Solis '%s': stav měniče %s (0x%04X) — interní override, "
                           "force povely mohou být ignorovány", self.device_id, int(word), int(word))

    def _soc_guard(self, soc: float, power_w: float) -> None:
        import time as _t
        now = _t.monotonic()
        hist = getattr(self, "_soc_hist", None)
        if hist is None:
            hist = self._soc_hist = []
            self._soc_warn_ts = 0.0
        hist.append((now, soc))
        while hist and now - hist[0][0] > 900:
            hist.pop(0)
        if len(hist) < 2 or now - hist[0][0] < 600 or abs(power_w) < 800:
            return
        dsoc = soc - hist[0][1]
        if (power_w > 0 and dsoc < -1.0) or (power_w < 0 and dsoc > 1.0):
            if now - self._soc_warn_ts > 600:
                self._soc_warn_ts = now
                logger.warning(
                    "Solis '%s': znaménko battery_power (%+.0f W) nesedí s trendem SoC "
                    "(Δ %.1f %% za %.0f min) — zkontroluj směrové registry 33135/34291!",
                    self.device_id, power_w, dsoc, (now - hist[0][0]) / 60)

    async def read_raw(self) -> dict:
        """Pomůcka pro ladění: přečte klíčové registry a vrátí surové hodnoty."""
        def _run() -> dict:
            if self._client is None or not getattr(self._client, "connected", False):
                self._connect_sync()
            out: dict = {}
            for name, spec in {
                "pv_power": REG_PV_POWER, "energy_total": REG_ENERGY_TOTAL, "grid_meter": REG_GRID_METER,
            }.items():
                try:
                    out[name] = self._read_reg(spec)
                except Exception as exc:
                    out[name] = f"ERR: {exc}"
            for pack_id, regs in BATTERY_PACKS.items():
                for field, spec in regs.items():
                    try:
                        out[f"bat{pack_id}_{field}"] = self._read_reg(spec)
                    except Exception as exc:
                        out[f"bat{pack_id}_{field}"] = f"ERR: {exc}"
            return out

        return await asyncio.to_thread(_run)

    async def close(self) -> None:
        if self._client is not None:
            try:
                await asyncio.to_thread(self._client.close)
            except Exception:
                pass
            self._client = None
