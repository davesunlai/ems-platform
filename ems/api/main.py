"""REST API nad uloženou telemetrií + autentizace a RBAC."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from ems.auth import db as auth_db
from ems.auth.deps import require_permission
from ems.auth.routes import router as auth_router
from ems.modules import db as modules_db
from ems.modules.routes import router as modules_router
from ems.control import db as control_db
from ems.control.routes import router as control_router
from ems.forecast import db as forecast_db
from ems.forecast.routes import router as forecast_router
from ems.pricing import db as pricing_db
from ems.pricing.routes import router as pricing_router
from ems.planner import db as planner_db
from ems.planner.routes import router as planner_router
from ems.heatpump.routes import router as heatpump_router
from ems.evcharger.routes import router as evcharger_router
from ems.cars.routes import router as cars_router
from ems.emsbox.routes import router as emsbox_router
from ems.emsbox.ingest_routes import router as emsbox_ingest_router
from ems.market import db as market_db
from ems.market.routes import router as market_router
from ems.automation import db as automation_db
from ems.automation.routes import router as automation_router
from ems.ewelink.routes import router as ewelink_router
from ems.billing.routes import router as billing_router
from ems.contact.routes import router as contact_router
from ems.outputs.routes import router as outputs_router
from ems.settings.routes import router as settings_router
from ems.localities import db as localities_db
from ems.localities.routes import router as localities_router
from . import db

logger = logging.getLogger("ems.api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Idempotentně připrav schéma uživatelů a založ admina, pokud chybí.
    try:
        await auth_db.ensure_schema()
        await auth_db.seed_admin()
        from ems.auth import roles as auth_roles
        await auth_roles.ensure_schema()
        from ems.ui import icons as ui_icons
        await ui_icons.ensure_schema()
        await modules_db.ensure_schema()
        await control_db.ensure_schema()
        await control_db.ensure_queue_schema()
        await control_db.ensure_state_schema()
        await control_db.ensure_spot_rule_schema()
        await db.ensure_app_settings_schema()
        await db.ensure_state_schema()
        await market_db.ensure_schema()
        await market_db.ensure_history_schema()
        await automation_db.ensure_schema()
        await localities_db.ensure_schema()
        await forecast_db.ensure_schema()
        await pricing_db.ensure_schema()
        await planner_db.ensure_schema()
        from ems.heatpump import db as _hp_db
        await _hp_db.ensure_schema()
        from ems.evcharger import db as _ev_db
        await _ev_db.ensure_schema()
        from ems.cars import db as _cars_db
        await _cars_db.ensure_schema()
        from ems.battest import db as _bt_db
        await _bt_db.ensure_schema()
        from ems.emsbox import db as _eb_db
        await _eb_db.ensure_schema()
        from ems.bms import db as _bms_db
        await _bms_db.ensure_schema()
        from ems.bms import balance as _bms_balance
        await _bms_balance.ensure_schema()
        import asyncio as _aio
        app.state.bms_balance_task = _aio.create_task(_bms_balance.run_loop())   # ⚖ řídicí smyčka balancování (à 5 s)
        from ems.contact import db as contact_db
        await contact_db.ensure_schema()
        from ems.alerts import db as alerts_db
        await alerts_db.ensure_schema()
        from ems.outputs import db as outputs_db
        await outputs_db.ensure_schema()
        from ems.outages import db as outages_db
        await outages_db.ensure_schema()
        from ems.cells import db as cells_db
        await cells_db.ensure_schema()
        from ems.ewelink import store as ewelink_store
        await ewelink_store.ensure_schema()
    except Exception as exc:
        logger.error("Inicializace auth schématu selhala: %s", exc)
    yield
    await db.close_pool()


app = FastAPI(title="EMS Platform API", version="1.14.2", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/api/ui-defaults/{key}")
async def get_ui_default(key: str, _: dict = Depends(require_permission("read"))):
    """Sdílené výchozí UI volby (např. ikonky schématu) — nastavuje admin, platí pro všechny."""
    from ems.api.db import get_pool
    pool = await get_pool()
    async with pool.acquire() as conn:
        await conn.execute("CREATE TABLE IF NOT EXISTS ui_defaults (key TEXT PRIMARY KEY, value JSONB NOT NULL, "
                           "updated_at TIMESTAMPTZ NOT NULL DEFAULT now())")
        v = await conn.fetchval("SELECT value FROM ui_defaults WHERE key=$1", key)
    import json as _json
    return {"key": key, "value": (_json.loads(v) if isinstance(v, str) else v) or {}}


@app.put("/api/ui-defaults/{key}")
async def set_ui_default(key: str, body: dict, user: dict = Depends(require_permission("admin"))):
    from ems.api.db import get_pool
    import json as _json
    pool = await get_pool()
    async with pool.acquire() as conn:
        await conn.execute("CREATE TABLE IF NOT EXISTS ui_defaults (key TEXT PRIMARY KEY, value JSONB NOT NULL, "
                           "updated_at TIMESTAMPTZ NOT NULL DEFAULT now())")
        await conn.execute("INSERT INTO ui_defaults (key, value) VALUES ($1, $2::jsonb) "
                           "ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()",
                           key, _json.dumps(body))
    return {"key": key, "value": body, "by": user.get("username")}


@app.get("/api/localities/{loc_id}/audit/snapshot")
async def audit_snapshot(loc_id: int, user: dict = Depends(require_permission("read"))):
    """🔎 Kompletní audit: hodnoty + vzorce + registry + řídicí logika + kontrola pravidel; markdown k odeslání."""
    from ems.api.db import get_pool as _gp
    pool = await _gp()
    async with pool.acquire() as conn:
        am = await conn.fetchval("SELECT audit_mode FROM localities WHERE id=$1", loc_id)
    if not am:
        raise HTTPException(status_code=400, detail="režim auditu není u lokality zapnutý")
    from ems.audit.flow import build_audit, to_markdown
    a = await build_audit(loc_id)
    extra = None
    try:
        from ems.planner.routes import check_time_rules
        extra = await check_time_rules(loc_id, user)
    except Exception as exc:
        extra = {"error": str(exc)}
    return {"json": a, "rules": extra, "markdown": to_markdown(a, extra)}


@app.get("/api/ui-prefs/{key}")
async def get_ui_pref(key: str, user: dict = Depends(require_permission("read"))):
    """Osobní UI volby uživatele (např. ikonky schématu) — sledují ho napříč zařízeními."""
    from ems.api.db import get_pool
    import json as _json
    pool = await get_pool()
    async with pool.acquire() as conn:
        await conn.execute("CREATE TABLE IF NOT EXISTS ui_defaults (key TEXT PRIMARY KEY, value JSONB NOT NULL, "
                           "updated_at TIMESTAMPTZ NOT NULL DEFAULT now())")
        v = await conn.fetchval("SELECT value FROM ui_defaults WHERE key=$1", f"user:{user['username']}:{key}")
    return {"key": key, "value": (_json.loads(v) if isinstance(v, str) else v) or {}}


@app.put("/api/ui-prefs/{key}")
async def set_ui_pref(key: str, body: dict, user: dict = Depends(require_permission("read"))):
    from ems.api.db import get_pool
    import json as _json
    pool = await get_pool()
    async with pool.acquire() as conn:
        await conn.execute("CREATE TABLE IF NOT EXISTS ui_defaults (key TEXT PRIMARY KEY, value JSONB NOT NULL, "
                           "updated_at TIMESTAMPTZ NOT NULL DEFAULT now())")
        await conn.execute("INSERT INTO ui_defaults (key, value) VALUES ($1, $2::jsonb) "
                           "ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()",
                           f"user:{user['username']}:{key}", _json.dumps(body))
    return {"key": key, "value": body}


@app.delete("/api/ui-prefs/{key}", status_code=204)
async def del_ui_pref(key: str, user: dict = Depends(require_permission("read"))):
    from ems.api.db import get_pool
    pool = await get_pool()
    async with pool.acquire() as conn:
        await conn.execute("DELETE FROM ui_defaults WHERE key=$1", f"user:{user['username']}:{key}")


@app.get("/api/version")
async def api_version():
    """Verze platformy pro hlavičku UI (bez auth — neškodný řetězec)."""
    import ems as _e
    return {"version": _e.__version__}


app.include_router(auth_router)
app.include_router(modules_router)
app.include_router(control_router)
app.include_router(forecast_router)
app.include_router(pricing_router)
app.include_router(planner_router)
app.include_router(heatpump_router)
app.include_router(evcharger_router)
app.include_router(cars_router)
app.include_router(emsbox_router)
app.include_router(emsbox_ingest_router)
from ems.emsbox.console import router as console_router
app.include_router(console_router)
from ems.ui.icons import router as ui_icons_router
app.include_router(ui_icons_router)
app.include_router(market_router)
app.include_router(automation_router)
app.include_router(ewelink_router)
app.include_router(billing_router)
app.include_router(contact_router)
app.include_router(outputs_router)
app.include_router(settings_router)
app.include_router(localities_router)
from ems.outages.routes import router as outages_router
app.include_router(outages_router)
from ems.cells.routes import router as cells_router  # noqa: E402
app.include_router(cells_router)
from ems.battest.routes import router as battest_router  # noqa: E402
app.include_router(battest_router)
from ems.bms.routes import router as bms_router  # noqa: E402
app.include_router(bms_router)
from ems.gridprot.routes import router as gridprot_router  # noqa: E402
app.include_router(gridprot_router)
from ems.bms.balance import router as bms_balance_router  # noqa: E402
app.include_router(bms_balance_router)
from ems.energyhist.routes import router as energyhist_router  # noqa: E402
app.include_router(energyhist_router)
from ems.datadiag.routes import router as datadiag_router  # noqa: E402
app.include_router(datadiag_router)
from ems.alerts.routes import router as alerts_router
app.include_router(alerts_router)

# Telemetrie vyžaduje oprávnění "read".
read = require_permission("read")


@app.get("/api/health")
async def health() -> dict:
    return {"status": "ok"}


@app.get("/api/devices")
async def devices(_: dict = Depends(read)) -> list[dict]:
    return await db.list_devices()


@app.get("/api/devices/{device_id}/latest")
async def latest(device_id: str, _: dict = Depends(read)) -> dict:
    rows = await db.latest_for_device(device_id)
    metrics = {
        r["metric"]: {
            "value": r["value"],
            "unit": r["unit"],
            "quality": r["quality"],
            "time": r["time"].isoformat(),
        }
        for r in rows
    }
    states = await db.latest_states(device_id)
    return {"device_id": device_id, "metrics": metrics, "states": states, "active": bool(metrics)}


@app.get("/api/devices/aggregate-now")
async def devices_aggregate_now(ids: str, loc: int | None = None, _: dict = Depends(read)) -> dict:
    dev_ids = [x for x in ids.split(",") if x]
    out = await db.aggregate_now(dev_ids)
    if loc is not None:
        from ems.localities import db as loc_db
        from ems.billing import db as billing_db
        L = await loc_db.get(loc)
        if L:
            mode = L.get("pricing_mode") or "spot"
            out["pricing_mode"] = mode
            if mode == "tariff":
                ti, te = float(L.get("tariff_import_czk") or 0), float(L.get("tariff_export_czk") or 0)
                out["import_czk"] = round(out.get("import_kwh", 0) * ti, 2)
                out["export_czk"] = round(out.get("export_kwh", 0) * te, 2)
            else:
                from ems.pricing import db as pricing_db
                tariff = await pricing_db.get_effective(loc)
                c = await billing_db.today_spot_cost(dev_ids, tariff)
                out["import_czk"], out["export_czk"] = c["import_czk"], c["export_czk"]
            try:
                from ems.planner import service as planner_service
                fdays = await planner_service.pv_forecast_days_kwh(loc)
                if fdays:
                    out["pv_forecast_days"] = fdays
                    out["pv_forecast_kwh"] = fdays[0]["kwh"]   # zpětná kompat (dnešek)
            except Exception:
                pass
            try:
                from ems.forecast import db as forecast_db
                out["cloud_days"] = await forecast_db.cloud_days(loc)   # [{day, cloud_pct}] dnes, zítra
            except Exception:
                pass
            try:
                from ems.planner import db as planner_db
                cfg = await planner_db.get_config(loc)
                out["max_charge_kw"] = float((cfg or {}).get("max_charge_kw") or 10)
                out["max_discharge_kw"] = float((cfg or {}).get("max_discharge_kw") or 10)
            except Exception:
                pass
            try:   # 🔎 režim auditu: vzorce/registry pro tooltipy ve schématu
                from ems.api.db import get_pool as _gp
                _pool = await _gp()
                async with _pool.acquire() as _c:
                    _am = await _c.fetchval("SELECT audit_mode FROM localities WHERE id=$1", loc)
                if _am:
                    from ems.audit.flow import build_audit
                    out["audit"] = (await build_audit(loc))["values"]
                    out["audit_mode"] = True
                    # měřené křížové kontroly pro přímé zobrazení u dopočtených čísel
                    xc = {}
                    for key in ("house_load_inv", "battery_power_inv", "inverter_ac_power"):
                        srcs = (out["audit"].get("load_w" if key != "battery_power_inv" else "battery_w") or {}).get("sources") or []
                        v = next((s.get("value") for s in srcs if s.get("metric") == key), None)
                        if v is not None:
                            xc[key] = v
                    out["xcheck"] = xc
            except Exception:
                pass
            try:   # který modul je řiditelný střídač (tlačítko NABÍT) — ne první zařízení lokality!
                from ems.planner.service import list_devices as _ld
                out["control_module"] = next((d["device_id"] for d in (await _ld())
                                              if d.get("locality_id") == loc and d.get("adapter") == "solis"
                                              and (d.get("control_enabled") or [])), None)
            except Exception:
                pass
    return out


@app.get("/api/devices/aggregate")
async def devices_aggregate(ids: str, metrics: str = "pv_power,load_power,grid_power",
                            minutes: int = 360, offset: int = 0, _: dict = Depends(read)) -> dict:
    minutes = max(360, min(minutes, 43200))
    offset = max(0, min(offset, 525600))
    dev_ids = [x for x in ids.split(",") if x]
    out = {}
    for met in [x for x in metrics.split(",") if x]:
        out[met] = await db.aggregate_history(dev_ids, met, minutes, offset)
    return {"minutes": minutes, "metrics": out}


@app.get("/api/devices/{device_id}/history")
async def device_history(device_id: str, metric: str, minutes: int = 360, offset: int = 0, _: dict = Depends(read)) -> dict:
    minutes = max(360, min(minutes, 43200))  # 6 h .. 30 dní
    offset = max(0, min(offset, 525600))      # až ~1 rok zpět
    points = await db.history(device_id, metric, minutes, offset)
    return {"device_id": device_id, "metric": metric, "points": points}
