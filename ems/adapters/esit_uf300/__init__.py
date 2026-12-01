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
    0x4100 + n×8 záznamy historie (480 událostí) — adaptér je nečte.
"""
from __future__ import annotations

import asyncio
import logging

from ems.core.interfaces import TelemetryAdapter
from ems.core.model import Measurement, Metric, Reading, UNIT_OF

logger = logging.getLogger(__name__)

REG_COUNT = 16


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
