"""🛡 Síťová ochrana (Esit UF300): detail na vyžádání — identifikace, nastavení, hodiny a historie událostí.
Čtení provede EMSBOX povelem `gridprot_read` (jen čtecí funkce Modbus); výsledek zůstává ve frontě povelů."""
from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException

from ems.auth.deps import require_permission

router = APIRouter(prefix="/api/gridprot", tags=["gridprot"])
read = require_permission("read")
ACTION = "gridprot_read"
PENDING_MAX_S = 180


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
    out: dict = {"module_id": module_id, "data": None, "fetched_at": None, "fetched_by": None, "pending": False, "error": None}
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
