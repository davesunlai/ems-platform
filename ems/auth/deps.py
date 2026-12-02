"""FastAPI závislosti pro autentizaci a kontrolu oprávnění."""
from __future__ import annotations

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .models import ROLE_PERMISSIONS  # noqa: F401  (vestavěné role)
from . import roles as _roles
from .security import decode_token

_bearer = HTTPBearer(auto_error=False)
_STATES: dict = {"at": 0.0, "users": {}}
STATE_TTL_S = 20.0


def invalidate_states() -> None:
    _STATES["at"] = 0.0


async def _user_state(username: str):
    """Stav účtu z databáze (krátká cache): dlouhé tokeny musí jít zneplatnit a změna role se má projevit hned."""
    import time
    if time.monotonic() - _STATES["at"] > STATE_TTL_S or (username not in _STATES["users"] and time.monotonic() - _STATES["at"] > 2.0):
        from . import db
        try:
            _STATES["users"] = await db.token_states()
            _STATES["at"] = time.monotonic()
        except Exception:
            if not _STATES["users"]:
                raise
    return _STATES["users"].get(username)


async def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> dict:
    if creds is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Chybí token")
    try:
        payload = decode_token(creds.credentials)
    except Exception:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Neplatný token")
    st = await _user_state(payload.get("sub"))
    if st is None or not st[0]:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Účet neexistuje nebo je vypnutý")
    if st[2] and float(payload.get("iat") or 0) < st[2]:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Přihlášení bylo zrušeno (změna hesla nebo odhlášení všech zařízení)")
    role = st[1] or payload.get("role", "")
    return {
        "username": payload.get("sub"),
        "role": role,
        "permissions": _roles.permissions_for(role),
    }


def require_permission(permission: str):
    async def dependency(user: dict = Depends(get_current_user)) -> dict:
        if permission not in user["permissions"]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Chybí oprávnění '{permission}'",
            )
        return user
    return dependency
