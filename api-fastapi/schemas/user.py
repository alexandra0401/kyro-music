from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

Rol = Literal["oyente", "artista", "soporte", "finanzas", "admin"]


# 1. Esquema Base: lo común a todos
class UserBase(BaseModel):
    email: EmailStr = Field(..., description="Correo válido", examples=["ana@gmail.com"])
    username: str = Field(..., min_length=5, max_length=15, description="Entre 5 y 15 caracteres", examples=["ana_music"])
    role: Optional[Rol] = Field("oyente", description="Rol del usuario (por defecto 'oyente')")


# 2. Entrada (registro / creación): hereda de UserBase y agrega la contraseña
class UserCreate(UserBase):
    password: str = Field(
        ...,
        min_length=10,
        description="Mínimo 10 caracteres. Nunca se guarda ni se devuelve en texto plano.",
        examples=["MiClaveSegura#2026"],
    )
    celular: Optional[str] = Field(None, pattern=r"^3\d{9}$", description="Celular colombiano de 10 dígitos (opcional)", examples=["3001234567"])


# 3. Actualización: todo opcional
class UserUpdate(BaseModel):
    email: Optional[EmailStr] = Field(None, examples=["nuevo@gmail.com"])
    username: Optional[str] = Field(None, min_length=5, max_length=15, examples=["ana_nueva"])
    role: Optional[Rol] = None
    password: Optional[str] = Field(None, min_length=10, examples=["OtraClaveSegura#2026"])
    is_active: Optional[bool] = None


# 4. Salida: lo que ve el cliente. NO incluye la contraseña.
#    (email y username se redefinen sin reglas: las cuentas viejas de Kyro pueden tener nombres de otra longitud.)
class UserOut(UserBase):
    email: str
    username: str
    id: int
    is_active: bool
    created_at: datetime
    saldo_monedas: int = Field(0, description="Monedas actuales (solo lectura: se mueven desde la app Kyro)")

    model_config = ConfigDict(from_attributes=True)

    @field_validator("created_at")
    @classmethod
    def _utc(cls, v: datetime) -> datetime:
        """MySQL guarda la fecha en UTC sin zona; aquí se marca como UTC para que el cliente la muestre en su hora local."""
        return v.replace(tzinfo=timezone.utc) if v.tzinfo is None else v


class Token(BaseModel):
    """Respuesta obligatoria del estándar OAuth2."""

    access_token: str
    token_type: str
