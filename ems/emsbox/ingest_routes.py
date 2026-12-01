"""Ingest API pro EMSBOX: telemetrie (store-and-forward) + heartbeat. Auth box tokenem."""
from __future__ import annotations

import logging
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from ems.core.model import Metric, UNIT_OF
from ems.core.diag import keep_metric
from . import db
from .auth import box_auth

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/ingest/v1", tags=["emsbox-ingest"])

_UNITS = {m.value: UNIT_OF.get(m, "") for m in Metric}


class TelemetryRow(BaseModel):
    device_uid: str
    ts: str
    metrics: dict[str, float | list[float]]


class TelemetryBody(BaseModel):
    box_id: int
    batch_id: str
    box_time: str | None = None
    rows: list[TelemetryRow] = Field(default_factory=list)


@router.post("/telemetry")
async def ingest_telemetry(body: TelemetryBody, box: dict = Depends(box_auth)) -> dict:
    if body.box_id != box["id"]:
        raise HTTPException(status_code=403, detail="box_id nesouhlasí s tokenem")
    if len(body.rows) > db.MAX_BATCH_ROWS:
        raise HTTPException(status_code=413, detail=f"max {db.MAX_BATCH_ROWS} řádků / batch")
    if await db.batch_already_seen(body.batch_id, box["id"]):
        return {"ack": body.batch_id, "accepted": 0, "duplicates": len(body.rows), "note": "batch už přijat"}
    mods = await db.modules_for_box(box["id"])
    allowed = {m["id"]: (m.get("params") or {}) for m in mods}
    rows, skipped = [], 0
    for r in body.rows:
        if r.device_uid not in allowed:          # bezpečnost: jen moduly tohoto boxu
            skipped += 1
            continue
        mparams = allowed[r.device_uid]
        try:
            ts = datetime.fromisoformat(r.ts.replace("Z", "+00:00"))
        except ValueError:
            skipped += 1
            continue
        arrays = {k: v for k, v in r.metrics.items() if isinstance(v, list)}
        if arrays:
            try:
                from ems.bms import db as bms_db
                await bms_db.maybe_store(r.device_uid, ts, arrays)
            except Exception as exc:
                logger.warning("bms_cells %s: %s", r.device_uid, exc)
        for metric, val in r.metrics.items():
            if isinstance(val, list):
                continue
            if not keep_metric(metric, mparams, r.device_uid, ts, val):   # 🔬 diagnostika mimo okno / pomalé 1×/min
                continue
            rows.append((ts, r.device_uid, metric, val, _UNITS.get(metric, "")))
    accepted = await db.insert_rows(rows)
    await db.touch_ingest(box["id"], accepted)
    # 🚗 wallbox za boxem: ze zaslaných ev_* metrik obnovit snapshot → ev_telemetry + relace (jako poll_device na serveru)
    try:
        ev_mods = {m["id"]: m for m in mods if m.get("adapter") == "goe_charger"}
        if ev_mods:
            from ems.evcharger import db as ev_db
            from ems.evcharger import service as ev_service
            for r in body.rows:
                if r.device_uid in ev_mods and "ev_car_state" in r.metrics:
                    snap = _ev_snapshot_from_metrics(r.metrics)
                    await ev_db.insert(r.device_uid, snap)
                    await ev_service.on_snapshot(r.device_uid, snap, ev_mods[r.device_uid].get("locality_id"))
    except Exception as exc:
        logger.debug("ev snapshot z boxu: %s", exc)
    dup = len(rows) - accepted
    try:
        tss = [r[0] for r in rows]
        await db.record_sync(box["id"], len(rows), accepted, dup,
                             min(tss) if tss else None, max(tss) if tss else None)
    except Exception as exc:                      # evidence nesmí shodit ingest
        logger.warning("record_sync box %s: %s", box["id"], exc)
    if skipped:
        logger.warning("EMSBOX %s: %s řádků odmítnuto (cizí device_uid / vadný ts)", box["id"], skipped)
    return {"ack": body.batch_id, "accepted": accepted, "duplicates": dup, "skipped": skipped}


def _ev_snapshot_from_metrics(m: dict) -> dict:
    """ev_* metriky z boxu → plochý snapshot pro ev_telemetry (klíče jako GoeChargerAdapter.parse)."""
    g = m.get
    return {"car": g("ev_car_state"), "amp_set": g("ev_amp_set"), "amp_allowed": g("ev_amp_allowed"),
            "phase_mode": g("ev_phase_mode"), "force": g("ev_force"), "model_status": g("ev_model_status"),
            "error": g("ev_error"), "u_l1": g("ev_voltage_l1"), "u_l2": g("ev_voltage_l2"), "u_l3": g("ev_voltage_l3"),
            "i_l1": g("ev_current_l1"), "i_l2": g("ev_current_l2"), "i_l3": g("ev_current_l3"),
            "power_w": g("ev_power"), "phases_active": g("ev_phases_active"), "temp_c": g("ev_temp"),
            "energy_total_wh": (g("ev_energy_total") or 0) * 1000 if g("ev_energy_total") is not None else None,
            "session_wh": (g("ev_session_kwh") or 0) * 1000 if g("ev_session_kwh") is not None else None,
            "allowed": (g("ev_force") != 1) if g("ev_force") is not None else None}


def _client_ip(request: Request) -> str | None:
    xff = request.headers.get("x-forwarded-for")
    if xff:
        return xff.split(",")[0].strip()
    return request.client.host if request.client else None


@router.post("/heartbeat")
async def ingest_heartbeat(body: dict, request: Request, box: dict = Depends(box_auth)) -> dict:
    if body.get("box_id") != box["id"]:
        raise HTTPException(status_code=403, detail="box_id nesouhlasí s tokenem")
    body["_public_ip"] = _client_ip(request)
    await db.heartbeat(box["id"], body)
    action = await db.pop_pending_action(box["id"])
    if action:
        logger.info("heartbeat box #%s: doručena servisní akce %s", box["id"], action)
    # server_time: box (RPi bez RTC) si ověří své hodiny i bez kernelového NTP příznaku
    from datetime import datetime as _dt, timezone as _tz
    return {"ok": True, "server_time": _dt.now(_tz.utc).isoformat(), **({"action": action} if action else {})}


# --- povelový kanál (varianta B): box čte i VYKONÁVÁ povely — jediný klient na střídači
CMD_MAX_AGE_MIN = 15


@router.get("/commands")
async def box_commands(box: dict = Depends(box_auth)) -> dict:
    """Čekající povely pro moduly tohoto boxu. Povely starší CMD_MAX_AGE_MIN
    (box byl offline) server rovnou zneplatní — stará force okna nesmí ožít."""
    from ems.control import db as control_db
    from ems.api.db import get_pool
    from .routes import build_config
    _, cfg_etag = await build_config(box["id"])
    mods = [m["id"] for m in await db.modules_for_box(box["id"])]
    cmds = await control_db.fetch_pending(mods)
    if not cmds:
        return {"commands": [], "config_etag": cfg_etag}
    pool = await get_pool()
    fresh = []
    # v1.12.10: zámek řízení (🧪 test baterie / ⚖ balancování) platí i pro moduly čtené přes EMSBOX —
    # dřív ho hlídal jen kolektor u přímo čtených modulů, takže ruční povel přes box prošel.
    try:
        from ems.battest import db as battest_db, engine as battest_engine
        locked, allowed = await battest_db.running_modules(), battest_engine.ALLOWED_SOURCES
    except Exception:
        locked, allowed = set(), set()
    async with pool.acquire() as conn:
        for c in cmds:
            if c["module_id"] in locked:
                src = (c["params"] or {}).get("source") or c.get("username") or "manual"
                if src not in allowed and c["action"] not in ("force_poke", "read_controls", "read_holding", "read_input"):
                    await control_db.complete(c["id"], False, {"error": "běží test baterie nebo balancování — povel odmítnut", "source": src})
                    logger.info("zámek řízení: povel #%s %s od %s odmítnut", c["id"], c["action"], src)
                    continue
            age_min = await conn.fetchval(
                "SELECT EXTRACT(EPOCH FROM (now() - created_at)) / 60 FROM control_queue WHERE id = $1", c["id"])
            if age_min is not None and age_min > CMD_MAX_AGE_MIN:
                await control_db.complete(c["id"], False,
                                          {"error": f"expiroval ({age_min:.0f} min) — box byl offline"})
            else:
                fresh.append(c)
    return {"commands": fresh, "config_etag": cfg_etag}


class CommandResult(BaseModel):
    id: int
    module_id: str
    action: str
    params: dict = Field(default_factory=dict)
    username: str | None = None
    ok: bool
    result: dict = Field(default_factory=dict)


@router.post("/command-result")
async def box_command_result(body: CommandResult, box: dict = Depends(box_auth)) -> dict:
    from ems.control import db as control_db
    mods = {m["id"] for m in await db.modules_for_box(box["id"])}
    if body.module_id not in mods:
        raise HTTPException(status_code=403, detail="modul nepatří tomuto boxu")
    await control_db.complete(body.id, body.ok, body.result)
    if body.action in ("gridprot_write", "gridprot_set_clock"):     # 🛡 zápis do síťové ochrany: událost + oznámení + nové načtení
        try:
            from ems.gridprot.routes import on_write_result
            await on_write_result(body.module_id, body.action, body.username, body.ok, body.result)
        except Exception as exc:
            logger.warning("gridprot: zpracování výsledku zápisu selhalo: %s", exc)
    if body.ok and body.action in ("ev_set", "ev_release"):      # wallbox za boxem: stav = cíl EMS
        try:
            tgt = (body.result or {}).get("target")
            if body.action == "ev_set" and tgt is None:
                tgt = {k: body.params.get(k) for k in ("amp", "psm", "frc", "dwo") if k in (body.params or {})}
            await control_db.set_state(body.module_id, "ev_set" if (body.action == "ev_set" and tgt) else "idle",
                                       {**(body.params or {}), "target": tgt or {}},
                                       source=(body.params or {}).get("source", "manual"), username=body.username)
        except Exception:
            pass
    if body.ok and body.action in ("force_charge", "force_discharge", "stop", "spiral"):
        # zrcadlí process_queue: stav + notifikace operace
        try:
            act = "idle" if body.action == "stop" else body.action
            await control_db.set_state(body.module_id, act, body.params,
                                       source=(body.params or {}).get("source", "manual"),
                                       username=body.username)
        except Exception:
            pass
        try:
            if (body.params or {}).get("source") == "bms_balance":
                raise LookupError("kroky balancování se neoznamují")     # ⚖ jen e-mail při spuštění a po skončení (v1.12.10)
            from ems.alerts import db as alerts_db
            from ems.notify import dispatch as notify_dispatch
            from ems.api.db import get_pool
            pool = await get_pool()
            async with pool.acquire() as conn:
                loc_id = await conn.fetchval("SELECT locality_id FROM modules WHERE id = $1", body.module_id)
            p = body.params or {}
            pw = p.get("power")
            label = {"force_charge": "Vynucené nabíjení", "force_discharge": "Vybíjení do sítě",
                     "spiral": "Spirála", "stop": "Návrat do Self-Use (stop)"}[body.action]
            src = p.get("source") or "manual"
            parts = []
            if body.action == "stop":
                parts.append("řízení zastaveno")
            elif pw is not None:
                parts.append(f"{pw/100:.1f} kW")
            parts.append("ručně" if src == "manual" else src)
            if p.get("reason"):
                parts.append(p["reason"])
            parts.append("přes EMSBOX")
            kind = "stop" if body.action == "stop" else body.action
            await alerts_db.record_event(loc_id, kind, f"{label} – {body.module_id}", " · ".join(parts))
            await notify_dispatch.notify_new_alerts()
        except Exception as exc:
            logger.debug("notifikace povelu přes box: %s", exc)
    return {"ok": True}
