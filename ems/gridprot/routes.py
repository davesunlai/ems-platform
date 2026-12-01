"""🛡 Síťová ochrana (Esit UF300): detail na vyžádání — identifikace, nastavení, hodiny a historie událostí.
Čtení provede EMSBOX povelem `gridprot_read` (jen čtecí funkce Modbus); výsledek zůstává ve frontě povelů."""
from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from ems.auth.deps import require_permission

router = APIRouter(prefix="/api/gridprot", tags=["gridprot"])
read = require_permission("read")
write = require_permission("gridprot_write")      # zvláštní právo — nemá ho automaticky žádná role, přiděluje admin
ACTION = "gridprot_read"
WRITE_ACTIONS = ("gridprot_write", "gridprot_set_clock")
PENDING_MAX_S = 180
CONFIRM_WORD = "ZAPSAT"


def diff_params(before: list[int] | None, after: list[int] | None) -> list[str]:
    """Čitelný rozdíl dvou nastavení (registry 0–23) — pro přehled změn, události a audit."""
    from ems.adapters.esit_uf300 import decode_params
    if not before or not after or len(before) < 24 or len(after) < 24:
        return []
    a, b = decode_params(before), decode_params(after)
    num = lambda v: f"{v:g}".replace(".", ",")
    out = []
    for x, y in zip(a["stages"], b["stages"]):
        if x["limit"] != y["limit"]:
            out.append(f"{x['key']} mez {num(x['limit'])} → {num(y['limit'])} {x['unit']}")
        if x["delay_s"] != y["delay_s"]:
            out.append(f"{x['key']} čas vybavení {num(x['delay_s'])} → {num(y['delay_s'])} s")
    if a["reconnect_s"] != b["reconnect_s"]:
        out.append(f"čas znovupřipojení {num(a['reconnect_s'])} → {num(b['reconnect_s'])} s")
    return out


async def _module(module_id: str):
    from ems.modules import db as modules_db
    mod = await modules_db.get(module_id)
    if mod is None or getattr(mod, "adapter", None) != "esit_uf300":
        raise HTTPException(status_code=404, detail="Modul síťové ochrany nenalezen")
    return mod


@router.get("/{module_id}")
async def detail(module_id: str, _: dict = Depends(read)) -> dict:
    """Poslední úspěšně načtený detail + stav právě běžícího načítání."""
    await _module(module_id)
    from ems.api.db import get_pool
    pool = await get_pool()
    async with pool.acquire() as conn:
        done = await conn.fetchrow(
            "SELECT result, executed_at, username FROM control_queue WHERE module_id = $1 AND action = $2 AND status = 'done' "
            "ORDER BY id DESC LIMIT 1", module_id, ACTION)
        last = await conn.fetchrow(
            "SELECT id, status, result, created_at, EXTRACT(EPOCH FROM (now() - created_at)) AS age FROM control_queue "
            "WHERE module_id = $1 AND action = $2 ORDER BY id DESC LIMIT 1", module_id, ACTION)
    jl = lambda v: json.loads(v) if isinstance(v, str) else v
    async with pool.acquire() as conn:
        wr = await conn.fetch(
            "SELECT id, action, status, username, params, result, created_at, EXTRACT(EPOCH FROM (now() - created_at)) AS age "
            "FROM control_queue WHERE module_id = $1 AND action = ANY($2::text[]) ORDER BY id DESC LIMIT 12", module_id, list(WRITE_ACTIONS))
    writes = []
    for w in wr:
        res, par = jl(w["result"]) or {}, jl(w["params"]) or {}
        stale = w["status"] == "pending" and float(w["age"] or 0) >= PENDING_MAX_S
        writes.append({"id": w["id"], "action": w["action"], "status": "error" if stale else w["status"], "username": w["username"],
                       "created_at": w["created_at"].isoformat(), "same": bool(par.get("same")),
                       "verified": res.get("verified"), "error": "EMSBOX neodpověděl do 3 minut" if stale else res.get("error"), "note": res.get("note"),
                       "diff": diff_params(res.get("before"), res.get("after")) if w["action"] == "gridprot_write" else [],
                       "clock": {k: res.get(k) for k in ("before", "after", "drift_s")} if w["action"] == "gridprot_set_clock" else None,
                       "can_restore": w["action"] == "gridprot_write" and bool(res.get("changed")) and bool(res.get("before"))})
    from ems.adapters.esit_uf300 import LIMITS, RECONNECT_RANGE
    out: dict = {"module_id": module_id, "data": None, "fetched_at": None, "fetched_by": None, "pending": False, "error": None,
                 "can_write": "gridprot_write" in (_.get("permissions") or ()), "writes": writes,
                 "write_pending": any(w["status"] == "pending" for w in writes), "confirm_word": CONFIRM_WORD,
                 "limits": {k: list(v) for k, v in LIMITS.items()}, "reconnect_range": list(RECONNECT_RANGE)}
    if done is not None:
        out.update(data=jl(done["result"]), fetched_at=done["executed_at"].isoformat() if done["executed_at"] else None,
                   fetched_by=done["username"])
    if last is not None:
        if last["status"] == "pending":
            out["pending"] = float(last["age"] or 0) < PENDING_MAX_S
            if not out["pending"]:
                out["error"] = "EMSBOX na požadavek neodpověděl do 3 minut (je box online a modul připojený?)"
        elif last["status"] == "error":
            out["error"] = (jl(last["result"]) or {}).get("error") or "načtení selhalo"
    return out


@router.post("/{module_id}/refresh")
async def refresh(module_id: str, user: dict = Depends(read)) -> dict:
    """Zařadí načtení z ochrany. Jen čtení — nic se do ochrany nezapisuje, proto stačí právo čtení."""
    await _module(module_id)
    from ems.api.db import get_pool
    from ems.control import db as control_db
    pool = await get_pool()
    async with pool.acquire() as conn:
        busy = await conn.fetchval(
            "SELECT count(*) FROM control_queue WHERE module_id = $1 AND action = $2 AND status = 'pending' "
            "AND created_at > now() - make_interval(secs => $3)", module_id, ACTION, PENDING_MAX_S)
    if busy:
        return {"queued": False, "pending": True}
    cmd_id = await control_db.enqueue(module_id, ACTION, {"source": "gridprot"}, (user or {}).get("username"))
    return {"queued": True, "id": cmd_id}


class WriteIn(BaseModel):
    changes: dict = {}
    expected_raw: list[int] | None = None
    same: bool = False            # zkouška zápisu: zapíše přesně to, co je v ochraně
    confirm: str = ""


async def _enqueue_write(module_id: str, action: str, params: dict, user: dict) -> int:
    from ems.api.db import get_pool
    from ems.control import db as control_db
    pool = await get_pool()
    async with pool.acquire() as conn:
        busy = await conn.fetchval(
            "SELECT count(*) FROM control_queue WHERE module_id = $1 AND action = ANY($2::text[]) AND status = 'pending' "
            "AND created_at > now() - make_interval(secs => $3)", module_id, list(WRITE_ACTIONS), PENDING_MAX_S)
    if busy:
        raise HTTPException(status_code=409, detail="Jiný zápis do ochrany ještě běží — počkej na jeho výsledek")
    cmd_id = await control_db.enqueue(module_id, action, {**params, "source": "gridprot"}, user.get("username"))
    try:
        await control_db.record(user.get("username"), module_id, action, params, True, {"queued": cmd_id})
    except Exception:
        pass
    return cmd_id


@router.post("/{module_id}/write")
async def write_params(module_id: str, body: WriteIn, user: dict = Depends(write)) -> dict:
    """Zařadí zápis nastavení do ochrany. Vyžaduje právo gridprot_write a opsané potvrzovací slovo."""
    await _module(module_id)
    if body.confirm.strip().upper() != CONFIRM_WORD:
        raise HTTPException(status_code=400, detail=f"Pro zápis opiš potvrzovací slovo {CONFIRM_WORD}")
    from ems.adapters.esit_uf300 import decode_params, encode_params, validate_params
    if not body.expected_raw or len(body.expected_raw) != 24:
        raise HTTPException(status_code=400, detail="Chybí naposledy načtené nastavení — nejdřív dej „Načíst z ochrany“")
    try:
        new = encode_params(body.expected_raw, body.changes)
    except (ValueError, TypeError) as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    errs = validate_params(decode_params(new))
    if errs:
        raise HTTPException(status_code=400, detail="; ".join(errs))
    if new == list(body.expected_raw) and not body.same:
        raise HTTPException(status_code=400, detail="Žádná změna k zápisu")
    cmd_id = await _enqueue_write(module_id, "gridprot_write",
                                  {"changes": body.changes, "expected_raw": list(body.expected_raw), "same": bool(body.same)}, user)
    return {"queued": True, "id": cmd_id, "diff": diff_params(list(body.expected_raw), new)}


class ConfirmIn(BaseModel):
    confirm: str = ""


@router.post("/{module_id}/restore/{cmd_id}")
async def restore(module_id: str, cmd_id: int, body: ConfirmIn, user: dict = Depends(write)) -> dict:
    """Vrátí nastavení, které v ochraně bylo před zadaným zápisem (jen upravitelné hodnoty)."""
    await _module(module_id)
    if body.confirm.strip().upper() != CONFIRM_WORD:
        raise HTTPException(status_code=400, detail=f"Pro zápis opiš potvrzovací slovo {CONFIRM_WORD}")
    from ems.api.db import get_pool
    from ems.adapters.esit_uf300 import decode_params
    pool = await get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow("SELECT result FROM control_queue WHERE id = $1 AND module_id = $2 AND action = 'gridprot_write'", cmd_id, module_id)
    res = (json.loads(row["result"]) if row and isinstance(row["result"], str) else (row["result"] if row else None)) or {}
    before = res.get("before")
    if not before or len(before) != 24:
        raise HTTPException(status_code=404, detail="K tomuto zápisu není uložená záloha")
    p = decode_params(before)
    changes = {"stages": {s["key"]: {"limit": s["limit"], "delay_s": s["delay_s"]} for s in p["stages"]}, "reconnect_s": p["reconnect_s"]}
    new_id = await _enqueue_write(module_id, "gridprot_write", {"changes": changes, "expected_raw": None, "same": False, "restore_of": cmd_id}, user)
    return {"queued": True, "id": new_id}


@router.post("/{module_id}/clock")
async def set_clock(module_id: str, user: dict = Depends(write)) -> dict:
    """Seřídí hodiny ochrany podle času EMSBOXu."""
    await _module(module_id)
    return {"queued": True, "id": await _enqueue_write(module_id, "gridprot_set_clock", {}, user)}


async def on_write_result(module_id: str, action: str, username: str | None, ok: bool, result: dict) -> None:
    """Volá příjem výsledků z EMSBOXu: provozní událost + oznámení a hned nové načtení detailu, ať web ukazuje skutečný stav."""
    from ems.alerts import db as alerts_db
    from ems.control import db as control_db
    from ems.modules import db as modules_db
    from ems.notify import dispatch as notify_dispatch
    mod = await modules_db.get(module_id)
    name, loc = getattr(mod, "name", None) or module_id, getattr(mod, "locality_id", None)
    who = username or "neznámý uživatel"
    res = result or {}
    if action == "gridprot_set_clock":
        title = (f"🛡 Síťová ochrana: hodiny seřízeny – {name}" if ok else f"⚠ Síťová ochrana: seřízení hodin selhalo – {name}")
        detail = (f"Uživatel {who}. Hodiny ochrany {res.get('before')} → {res.get('after')}." if ok else f"Uživatel {who}. {res.get('error')}")
    else:
        diff = diff_params(res.get("before"), res.get("after"))
        good = ok and res.get("verified")
        if good and not diff:
            title, detail = f"🛡 Síťová ochrana: zkouška zápisu beze změny – {name}", f"Uživatel {who}. {res.get('note') or 'Nastavení zapsáno ve stejné podobě a ověřeno zpětným vyčtením.'}"
        elif good:
            title, detail = f"🛡 Síťová ochrana: NASTAVENÍ ZMĚNĚNO – {name}", f"Uživatel {who}. Změny: {'; '.join(diff)}. Ověřeno zpětným vyčtením."
        else:
            title = f"⚠ Síťová ochrana: zápis nastavení SELHAL nebo nesouhlasí – {name}"
            detail = (f"Uživatel {who}. {res.get('error') or 'Zpětně vyčtené nastavení neodpovídá zapsanému.'} "
                      f"Skutečně změněno: {'; '.join(diff) or 'nic'}. Zkontroluj nastavení v Detailu ochrany, případně vrať zálohu.")
    await alerts_db.record_event(loc, "inverter", title, detail)
    await notify_dispatch.notify_new_alerts()
    await control_db.enqueue(module_id, ACTION, {"source": "gridprot", "after": action}, username)
