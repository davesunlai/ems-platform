"""Hašování hesel (bcrypt) a JWT tokeny."""
from __future__ import annotations

import os
import time

import bcrypt
import jwt

JWT_SECRET = os.getenv("EMS_JWT_SECRET", "dev-insecure-change-me")
JWT_ALG = "HS256"
# v1.15.2: přihlášení drží, dokud se uživatel neodhlásí. Token platí TOKEN_DAYS a web si ho průběžně obnovuje
# (/api/auth/renew), takže vyprší jen zařízení, které se víc než TOKEN_DAYS nepřipojilo. Zneplatnit ho lze změnou
# hesla, deaktivací účtu nebo „odhlásit všechna zařízení“ (users.tokens_valid_from, viz deps.get_current_user).
TOKEN_DAYS = int(os.getenv("EMS_TOKEN_DAYS", "400"))


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode(), hashed.encode())
    except ValueError:
        return False


def create_token(username: str, role: str) -> str:
    now = int(time.time())
    payload = {"sub": username, "role": role, "iat": now, "exp": now + TOKEN_DAYS * 86400}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALG)


def decode_token(token: str) -> dict:
    return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
