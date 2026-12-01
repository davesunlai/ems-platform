"""Esit UF300 — třístupňová napěťová a frekvenční ochrana FVE. USB (CH340) / Modbus RTU. JEN ČTENÍ.

Ochrana je certifikované zařízení s nastavením podle distributora: adaptér používá výhradně čtecí funkci 04
(vstupní registry) a NIKDY nic nezapisuje. Mapa není z dokumentace výrobce — nalezena průchodem 1. 12. 2026
na pilotu (115200 Bd 8N1, adresa 1, firmware řady 1.x):

  0–2     napětí L1–L3 [V]                 3      frekvence ×0,01 Hz
  4       stav ochrany (0 = bez poruchy; význam ostatních hodnot K OVĚŘENÍ podle návodu)
  5–7     průměr napětí L1–L3 [V]          8      neznámé (600 — nejspíš okno průměru v s)
  9       neznámé (2983)                   10–12  napětí L1–L3 ×0,1 V
  13–15   průměr napětí L1–L3 ×0,1 V (nejspíš desetiminutový, stupeň U>)
Uchovávací registry (funkce 03) nesou nastavení mezí a kalibraci — adaptér je nečte.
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
        add(Metric.GRIDPROT_STATUS, r[4])
        add(Metric.GRIDPROT_REG8, r[8])
        add(Metric.GRIDPROT_REG9, r[9])
        return Reading(device_id=self.device_id, measurements=out)
