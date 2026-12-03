"""Seguridad: hash de contraseñas (bcrypt), tokens JWT y dependencias que protegen las rutas."""
import os
from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
from fastapi import Depends, HTTPException, Request, status
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from core.database import get_db
from models.user import User

SECRET_KEY = os.getenv("SECRET_KEY")
ALGORITHM = os.getenv("ALGORITHM", "HS256")
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30"))

if not SECRET_KEY or SECRET_KEY.startswith("cambia-esto"):
    raise RuntimeError(
        "❌ ERROR DE CONFIGURACIÓN: falta una 'SECRET_KEY' propia en el archivo .env de api-fastapi.\n"
        '   Genera una con:  python -c "import secrets; print(secrets.token_hex(32))"'
    )


def _bytes(password: str) -> bytes:
    return password.encode("utf-8")[:72]  # bcrypt solo lee los primeros 72 bytes (igual que la app Kyro)


def hash_password(password: str) -> str:
    """bcrypt con sal aleatoria. Es el MISMO formato que usa la app Kyro, así una cuenta sirve en las dos."""
    return bcrypt.hashpw(_bytes(password), bcrypt.gensalt(10)).decode()


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return bcrypt.checkpw(_bytes(plain_password), hashed_password.encode())
    except Exception:  # noqa: BLE001
        return False


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    """Genera un JWT firmado con fecha de vencimiento (exp)."""
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


def get_token_from_request(request: Request) -> str:
    """Extrae el token del encabezado  Authorization: Bearer <token>."""
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token Bearer inválido o ausente",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return auth_header[7:]


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    """Decodifica el JWT y devuelve el usuario dueño del token."""
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="No se pudo validar las credenciales",
        headers={"WWW-Authenticate": "Bearer"},
    )
    token = get_token_from_request(request)
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        sub = payload.get("sub")
        user_id = int(sub)
    except (JWTError, TypeError, ValueError):
        raise credentials_exception
    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise credentials_exception
    return user


def get_current_active_user(current_user: User = Depends(get_current_user)) -> User:
    if not current_user.is_active:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Usuario inactivo")
    return current_user


def require_roles(*roles: str):
    """Autorización: deja pasar solo a los usuarios con alguno de estos roles.

    Uso:  Depends(require_roles("admin"))   o   Depends(require_roles("artista", "admin"))
    """

    def verificar(current_user: User = Depends(get_current_active_user)) -> User:
        if current_user.role not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"No tienes permiso para esta acción (se requiere rol: {', '.join(roles)}).",
            )
        return current_user

    return verificar
