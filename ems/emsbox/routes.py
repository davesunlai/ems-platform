"""EMSBOX — párování, config pull (box) + CRUD boxů a alert pravidel (uživatel)."""
from __future__ import annotations

import hashlib
import json

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel

from ems.auth.deps import require_permission
from . import db
from .auth import box_auth

router = APIRouter(prefix="/api", tags=["emsbox"])
read = require_permission("read")
control = require_permission("control")


class PairBody(BaseModel):
    code: str
    hw_info: dict | None = None


class AnnounceBody(BaseModel):
    fingerprint: str
    private_ip: str | None = None
    agent_version: str | None = None
    hw: dict | None = None


@router.post("/emsbox/announce")
async def announce(body: AnnounceBody, request: Request) -> dict:
    """Public: nespárovaný box se ohlásí (otisk HW + privátní IP; veřejnou vidí server).
    Ukládá se jen minimum, TTL úklid 7 dní, v přehledu se ukazují čerstvé (<10 min)."""
    xff = request.headers.get("x-forwarded-for")
    pub = xff.split(",")[0].strip() if xff else (request.client.host if request.client else None)
    await db.announce(body.fingerprint[:128], body.private_ip, pub, body.agent_version, body.hw)
    return {"ok": True}


@router.get("/emsboxes/overview")
async def emsboxes_overview(_: dict = Depends(read)) -> dict:
    """Flotila: všechny spárované boxy (vč. IP) + nespárované ohlášené boxy."""
    return await db.overview()


@router.post("/emsbox/pair")
async def pair(body: PairBody) -> dict:
    """Public + párovací kód (1 h platnost, jednorázový)."""
    res = await db.pair(body.code, body.hw_info)
    if not res:
        raise HTTPException(status_code=400, detail="neplatný nebo expirovaný párovací kód")
    return res


async def build_config(box_id: int) -> tuple[str, str]:
    """(json body, etag) — sdílené mezi /config a povelovým kanálem (signál změny)."""
    mods = await db.modules_for_box(box_id)
    devices = []
    for m in mods:
        tp = m.get("transport_params") or {}
        devices.append({
            "device_uid": m["id"],
            "name": m["name"],
            "adapter": m["adapter"],
            "device_type": m.get("device_type") or "generation",
            "transport": tp.get("transport", "modbus_tcp"),
            "params": {**(m.get("params") or {}), **{k: v for k, v in tp.items() if k != "transport"}},
            "poll_s": tp.get("poll_s", 10 if m["adapter"] == "esit_uf300" else 30),
        })
    from ems.api.db import get_pool
    pool = await get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "SELECT e.name, e.locality_id, l.name AS locality_name FROM emsbox e "
            "LEFT JOIN localities l ON l.id = e.locality_id WHERE e.id = $1", box_id)
    payload = {"box_id": box_id,
               "box_name": row["name"] if row else None,
               "locality": {"id": row["locality_id"], "name": row["locality_name"]} if row else None,
               "devices": devices,
               "settings": {"heartbeat_s": 60, "config_poll_s": 300, "max_batch_rows": db.BOX_BATCH_ROWS}}
    try:                                   # živé sledování článků BMS (jen když je okno otevřené)
        from ems.bms import live as _bms_live
        lv = {k: v for k, v in _bms_live.active().items() if any(d["device_uid"] == k for d in devices)}
        if lv:
            payload["settings"]["live"] = lv
            payload["settings"]["live_s"] = _bms_live.LIVE_S
    except Exception:
        pass
    body = json.dumps(payload, sort_keys=True, ensure_ascii=False)
    etag = '"' + hashlib.md5(body.encode()).hexdigest() + '"'
    return body, etag


@router.get("/emsbox/{box_id}/config")
async def box_config(box_id: int, request: Request, box: dict = Depends(box_auth)):
    """Config pull (ETag) — server je zdroj pravdy pro definici zařízení."""
    if box_id != box["id"]:
        raise HTTPException(status_code=403, detail="box_id nesouhlasí s tokenem")
    body, etag = await build_config(box_id)
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers={"ETag": etag})
    return Response(content=body, media_type="application/json", headers={"ETag": etag})


@router.get("/emsboxes")
async def all_boxes(_: dict = Depends(read)) -> list[dict]:
    """Všechny boxy (pro výběr v Modulech)."""
    from ems.api.db import get_pool
    pool = await get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            "SELECT e.id, e.name, e.status, e.locality_id, l.name AS locality_name, e.agent_version, "
            "e.last_heartbeat_body->'serial_ports' AS serial_ports "
            "FROM emsbox e LEFT JOIN localities l ON l.id = e.locality_id "
            "WHERE e.status != 'disabled' ORDER BY e.id")
    out = []
    for r in rows:
        d = dict(r)
        sp = d.get("serial_ports")
        if isinstance(sp, str):
            try:
                sp = json.loads(sp)
            except ValueError:
                sp = None
        d["serial_ports"] = sp if isinstance(sp, list) else None     # None = agent je ještě nehlásí (starší verze)
        out.append(d)
    return out


# --- uživatelské CRUD -------------------------------------------------------
class BoxCreate(BaseModel):
    name: str = "EMSBOX"


@router.get("/localities/{locality_id}/emsboxes")
async def list_boxes(locality_id: int, _: dict = Depends(read)) -> list[dict]:
    return await db.list_boxes(locality_id)


@router.post("/localities/{locality_id}/emsboxes")
async def create_box(locality_id: int, body: BoxCreate, _: dict = Depends(control)) -> dict:
    """Vytvoří párovací kód — box se založí až při spárování."""
    return await db.create_pairing_code(locality_id, body.name.strip() or "EMSBOX")


@router.delete("/emsbox/{box_id}")
async def delete_box(box_id: int, _: dict = Depends(control)) -> dict:
    await db.disable_box(box_id)
    return {"ok": True}


class AlertRuleIn(BaseModel):
    scope: str                      # locality | emsbox | device
    target_id: int | None = None
    kind: str                       # offline | fault | rtc_drift | buffer_high
    threshold_min: int = 15
    channel: str = "email"
    recipients: list[str] | None = None
    enabled: bool = True


def _validate_rule(d: AlertRuleIn) -> None:
    if d.scope not in ("locality", "emsbox", "device"):
        raise HTTPException(status_code=400, detail="scope: locality|emsbox|device")
    if d.kind not in ("offline", "fault", "rtc_drift", "buffer_high"):
        raise HTTPException(status_code=400, detail="kind: offline|fault|rtc_drift|buffer_high")
    if d.scope != "locality" and d.target_id is None:
        raise HTTPException(status_code=400, detail="scope emsbox/device vyžaduje target_id")


@router.get("/localities/{locality_id}/alert-rules")
async def rules_list(locality_id: int, _: dict = Depends(read)) -> list[dict]:
    return await db.alert_rules(locality_id)


@router.post("/localities/{locality_id}/alert-rules")
async def rules_create(locality_id: int, body: AlertRuleIn, _: dict = Depends(control)) -> dict:
    _validate_rule(body)
    rid = await db.alert_rule_create(locality_id, body.model_dump())
    return {"id": rid}


@router.put("/alert-rules/{rule_id}")
async def rules_update(rule_id: int, body: dict, _: dict = Depends(control)) -> dict:
    await db.alert_rule_update(rule_id, body)
    return {"ok": True}


@router.delete("/alert-rules/{rule_id}")
async def rules_delete(rule_id: int, _: dict = Depends(control)) -> dict:
    await db.alert_rule_delete(rule_id)
    return {"ok": True}


@router.get("/emsboxes/{box_id}/detail")
async def box_detail(box_id: int, user: dict = Depends(read)):
    """🔎 Detail boxu: vše, co o něm víme + evidence bufferování (epizody, dohrané řádky)."""
    d = await db.box_detail(box_id, include_actions="admin" in user.get("permissions", ()))
    if not d:
        raise HTTPException(status_code=404, detail="box nenalezen")
    return d


@router.get("/emsboxes/{box_id}/actions")
async def box_action_log(box_id: int, _: dict = Depends(require_permission("admin"))):
    """📜 Historie servisních akcí boxu (posledních 30)."""
    from . import db as _db
    return {"box_id": box_id, "actions": await _db.action_log(box_id)}


@router.post("/emsboxes/{box_id}/update-agent")
async def update_agent(box_id: int, user: dict = Depends(require_permission("admin"))):
    """⬆ Dálkový update agenta: box heartbeatem vyzvedne akci, zapíše /data/update_request,
    hostový emsbox-update.path spustí git pull + rebuild + restart (~3 min). Vyžaduje
    nainstalované systemd jednotky (provision.sh je zakládá; starší boxy jednorázově ručně)."""
    from . import db as _db
    ok = await _db.set_pending_action(box_id, "update_agent", user.get("username"))
    if not ok:
        raise HTTPException(status_code=404, detail="box neexistuje")
    try:
        from ems.alerts import db as alerts_db
        from ems.api.db import get_pool
        pool = await get_pool()
        async with pool.acquire() as conn:
            lid = await conn.fetchval("SELECT locality_id FROM emsbox WHERE id = $1", box_id)
        if lid:
            await alerts_db.record_event(lid, "config", f"Update agenta – box #{box_id}",
                                         f"vyžádal {user.get('username', '?')}")
    except Exception:
        pass
    return {"ok": True, "box_id": box_id, "action": "update_agent"}


@router.post("/emsboxes/{box_id}/reset-localui-password")
async def reset_localui_password(box_id: int, user: dict = Depends(require_permission("admin"))):
    """🔐 Dálkový reset UŽIVATELSKÉHO hesla lokálního UI boxu: box si akci vyzvedne
    s příštím heartbeatem (≤30 s), smaže /data/localui_auth.json a UI nabídne
    založení nového hesla. Topadmin hesla se netýká."""
    from . import db as _db
    ok = await _db.set_pending_action(box_id, "reset_localui_password", user.get("username"))
    if not ok:
        raise HTTPException(status_code=404, detail="box neexistuje")
    try:
        from ems.alerts import db as alerts_db
        from ems.api.db import get_pool
        pool = await get_pool()
        async with pool.acquire() as conn:
            lid = await conn.fetchval("SELECT locality_id FROM emsbox WHERE id = $1", box_id)
        if lid:
            await alerts_db.record_event(lid, "config", f"Reset hesla lokálního UI – box #{box_id}",
                                         f"vyžádal {user.get('username', '?')}")
    except Exception:
        pass
    return {"ok": True, "box_id": box_id, "action": "reset_localui_password"}
