"""Vykonání povelu přes adaptér — SDÍLENÉ mezi serverovým kolektorem a EMSBOX
agentem (žádné DB závislosti; adaptér drží jediné Modbus spojení)."""
from __future__ import annotations


async def dispatch_command(adapter, action: str, params: dict) -> dict:
    p = params or {}
    if action == "force_charge":
        return await adapter.set_force(1, p.get("power"))
    if action == "force_discharge":
        return await adapter.set_force(2, p.get("power"))
    if action == "stop":
        return await adapter.set_force(0)
    if action == "force_poke":
        return await adapter.poke_force(int(p["mode"]))
    if action == "set_work_mode":
        return await adapter.set_work_mode(int(p["word"]))
    if action == "set_charge_current":
        return await adapter.set_charge_current(float(p["amps"]))
    if action == "set_discharge_current":
        return await adapter.set_discharge_current(float(p["amps"]))
    if action == "set_soc_backup":
        return await adapter.set_soc_backup(float(p["pct"]))
    if action == "set_soc_force":
        return await adapter.set_soc_force(float(p["pct"]))
    if action == "read_controls":
        return {"controls": await adapter.read_controls()}
    if action == "write_holding":
        return await adapter.write_holding(int(p["addr"]), int(p["value"]))
    if action == "read_input":
        regs = await adapter.read_input(int(p["addr"]), int(p.get("count", 1)))
        return {"addr": int(p["addr"]), "values": regs}
    if action == "read_holding":
        regs = await adapter.read_holding(int(p["addr"]), int(p.get("count", 1)))
        return {"addr": int(p["addr"]), "values": regs}
    if action == "gridprot_read":                      # 🛡 Esit UF300: nastavení + hodiny + historie (jen čtení)
        return await adapter.read_detail()
    if action == "gridprot_write":                     # zápis nastavení ochrany (právo gridprot_write, ověřuje API)
        return await adapter.write_params(p.get("changes"), p.get("expected_raw"), bool(p.get("same")))
    if action == "gridprot_set_clock":
        return await adapter.set_clock()
    if action == "ev_set":
        t = {k: p[k] for k in ("amp", "psm", "frc", "dwo") if k in p}
        return await adapter.set_target(t, force=bool(p.get("force")))
    if action == "ev_release":
        return await adapter.release(permanent=bool(p.get("permanent")))
    raise ValueError(f"neznámý povel '{action}'")
