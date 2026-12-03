from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from core.database import get_db
from core.security import get_current_active_user, require_roles
from models.user import User
from schemas.user import UserCreate, UserOut, UserUpdate
from service.user_service import UserService

router = APIRouter()

PERSONAL = ("admin", "soporte")  # roles que pueden consultar cuentas ajenas


@router.get("/", response_model=List[UserOut])
def listar_usuarios(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(*PERSONAL)),
):
    """Lista los usuarios (solo administrador o soporte)."""
    return UserService(db).get_all(skip, limit)


@router.get("/{user_id}", response_model=UserOut)
def obtener_usuario(user_id: int, db: Session = Depends(get_db), actual: User = Depends(get_current_active_user)):
    """Un usuario puede ver su propia cuenta; administrador y soporte, cualquiera."""
    if actual.id != user_id and actual.role not in PERSONAL:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo puedes ver tu propia cuenta.")
    usuario = UserService(db).get_by_id(user_id)
    if not usuario:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Usuario no encontrado")
    return usuario


@router.post("/", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def crear_usuario(nuevo: UserCreate, db: Session = Depends(get_db), _: User = Depends(require_roles("admin"))):
    """El administrador crea una cuenta con cualquier rol."""
    servicio = UserService(db)
    if servicio.get_by_email(nuevo.email):
        raise HTTPException(status.HTTP_409_CONFLICT, "El correo electrónico ya está registrado.")
    if nuevo.celular and servicio.get_by_celular(nuevo.celular):
        raise HTTPException(status.HTTP_409_CONFLICT, "Ese celular ya está registrado.")
    return servicio.create(nuevo)


@router.put("/{user_id}", response_model=UserOut)
def actualizar_usuario(
    user_id: int, cambios: UserUpdate, db: Session = Depends(get_db), actual: User = Depends(get_current_active_user)
):
    """Actualiza solo los campos enviados. Cada quien edita su cuenta; solo el administrador cambia roles o estado."""
    es_admin = actual.role == "admin"
    if actual.id != user_id and not es_admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo puedes modificar tu propia cuenta.")
    if not es_admin and (cambios.role is not None or cambios.is_active is not None):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo un administrador puede cambiar el rol o el estado.")
    if actual.id == user_id and (cambios.role not in (None, actual.role) or cambios.is_active is False):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No puedes quitarte tu propio rol ni desactivar tu propia cuenta.")

    servicio = UserService(db)
    if cambios.email:
        otro = servicio.get_by_email(cambios.email)
        if otro and otro.id != user_id:
            raise HTTPException(status.HTTP_409_CONFLICT, "El correo electrónico ya está registrado.")
    usuario = servicio.update(user_id, cambios)
    if not usuario:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Usuario no encontrado")
    return usuario


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def eliminar_usuario(user_id: int, db: Session = Depends(get_db), actual: User = Depends(require_roles("admin"))):
    """Elimina un usuario sin historial (solo administrador). Si ya tiene movimientos, se desactiva en lugar de borrar."""
    if actual.id == user_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No puedes eliminar tu propia cuenta.")
    resultado = UserService(db).delete(user_id)
    if resultado == "no_existe":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Usuario no encontrado")
    if resultado == "con_datos":
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "La cuenta tiene movimientos de monedas y no se puede borrar. Desactívala con PUT {\"is_active\": false}.",
        )
