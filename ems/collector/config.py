"""Konfigurace kolektoru: zařízení z YAML + továrny na adaptéry a sinky."""
from __future__ import annotations

import os

import yaml

from ems.core.interfaces import Sink, TelemetryAdapter
from ems.core.model import Device


def load_devices(path: str) -> list[Device]:
    with open(path, "r", encoding="utf-8") as fh:
        raw = yaml.safe_load(fh) or {}
    return [Device(**d) for d in raw.get("devices", [])]


def build_adapter(device: Device) -> TelemetryAdapter:
    """Vytvoří instanci adaptéru podle device.adapter. Sem se přidávají nové typy."""
    name = device.adapter.lower()
    # Klíče určené jen pro UI/zobrazení — do konstruktoru adaptéru NEPATŘÍ.
    DISPLAY_ONLY = {"hidden_metrics", "control_enabled", "mppt_diag_until", "fast_window"}
    params = {k: v for k, v in device.params.items() if k not in DISPLAY_ONLY}
    if name == "mock":
        from ems.adapters.goodwe import MockInverterAdapter
        return MockInverterAdapter(device_id=device.id, **params)
    if name == "goodwe":
        from ems.adapters.goodwe import GoodweAdapter
        return GoodweAdapter(device_id=device.id, **params)
    if name == "solis":
        from ems.adapters.solis import SolisAdapter
        # V UI je Modbus jednotka pojmenovaná 'device_id' (=1) — koliduje s EMS
        # device_id (id modulu). Přemapuj na 'unit', ať se nepřepíše.
        if "device_id" in params and "unit" not in params:
            params["unit"] = params.pop("device_id")
        return SolisAdapter(device_id=device.id, device_type=device.type.value, **params)
    if name == "stiebel_isg":
        from ems.adapters.stiebel_isg import StiebelIsgAdapter
        if "device_id" in params and "unit" not in params:
            params["unit"] = params.pop("device_id")     # kolize s EMS device_id (jako u solis)
        return StiebelIsgAdapter(device_id=device.id, **params)
    if name == "goe_charger":
        from ems.adapters.goe_charger import GoeChargerAdapter
        return GoeChargerAdapter(device_id=device.id, **params)
    if name == "pylontech_sc0500":
        from ems.adapters.pylontech_sc0500 import PylontechSc0500Adapter
        if "device_id" in params and "unit" not in params:
            params["unit"] = params.pop("device_id")
        return PylontechSc0500Adapter(device_id=device.id, **{k: v for k, v in params.items() if k != "block_idx"})
    if name == "esit_uf300":
        from ems.adapters.esit_uf300 import EsitUf300Adapter
        if "device_id" in params and "unit" not in params:
            params["unit"] = params.pop("device_id")
        return EsitUf300Adapter(device_id=device.id, **params)
    if name == "uvr_cmi":
        from ems.adapters.uvr_cmi import UvrCmiAdapter
        return UvrCmiAdapter(device_id=device.id, **params)
    raise ValueError(f"Neznámý adaptér '{device.adapter}' pro zařízení '{device.id}'")


def build_sink() -> Sink:
    """Vybere sink podle proměnné prostředí EMS_SINK (stdout | timescale)."""
    kind = os.getenv("EMS_SINK", "stdout").lower()
    if kind == "stdout":
        from ems.sinks.stdout import StdoutSink
        return StdoutSink()
    if kind == "timescale":
        from ems.sinks.timescale import TimescaleSink
        dsn = os.getenv("EMS_DB_DSN", "postgresql://ems:ems@timescaledb:5432/ems")
        return TimescaleSink(dsn)
    raise ValueError(f"Neznámý sink '{kind}' (EMS_SINK)")
