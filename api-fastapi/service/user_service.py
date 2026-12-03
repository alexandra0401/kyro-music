from typing import List, Optional

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from core.security import hash_password
from core.utils import correo_clave, hoy
from models.transaccion import Transaccion
from models.user import User
from schemas.user import UserCreate, UserUpdate


class UserService:
    """Operaciones CRUD de usuarios (la capa de rutas solo enruta; aquí se toca la BD)."""

    def __init__(self, db: Session):
        self.db = db

    def get_all(self, skip: int = 0, limit: int = 50) -> List[User]:
        return self.db.query(User).order_by(User.id).offset(skip).limit(limit).all()

    def get_by_id(self, user_id: int) -> Optional[User]:
        return self.db.query(User).filter(User.id == user_id).first()

    def get_by_email(self, email: str) -> Optional[User]:
        """Busca por la huella del correo: 'a.b+x@gmail.com' y 'ab@gmail.com' son la misma cuenta."""
        return self.db.query(User).filter(User.email_key == correo_clave(email)).first()

    def get_by_celular(self, celular: str) -> Optional[User]:
        return self.db.query(User).filter(User.celular == celular).first()

    def _bono_bienvenida(self) -> int:
        fila = self.db.execute(text("SELECT valor FROM configuracion WHERE clave = 'bono_bienvenida'")).first()
        return int(fila[0]) if fila else 20

    def create(self, user_in: UserCreate) -> User:
        """Crea la cuenta y le da las monedas de bienvenida (una sola vez), todo en una transacción."""
        bono = self._bono_bienvenida()
        correo = str(user_in.email).strip().lower()
        db_user = User(
            username=user_in.username.strip(),
            email=correo,
            email_key=correo_clave(correo),
            celular=user_in.celular,
            hashed_password=hash_password(user_in.password),
            role=user_in.role or "oyente",
            saldo_monedas=bono,
            ultimo_bono=hoy(),  # el bono diario empieza mañana
        )
        self.db.add(db_user)
        self.db.flush()  # obtiene el id
        self.db.add(Transaccion(id_usuario=db_user.id, tipo="BIENVENIDA", monto_monedas=bono, motivo="Monedas de bienvenida"))
        self.db.commit()
        self.db.refresh(db_user)
        return db_user

    def update(self, user_id: int, user_in: UserUpdate) -> Optional[User]:
        db_user = self.get_by_id(user_id)
        if not db_user:
            return None
        cambios = user_in.model_dump(exclude_unset=True)
        if "password" in cambios:
            db_user.hashed_password = hash_password(cambios.pop("password"))
        if "email" in cambios:
            cambios["email"] = str(cambios["email"]).strip().lower()
            db_user.email_key = correo_clave(cambios["email"])
        for campo, valor in cambios.items():
            setattr(db_user, campo, valor)
        self.db.commit()
        self.db.refresh(db_user)
        return db_user

    def delete(self, user_id: int) -> str:
        """Devuelve 'ok', 'no_existe' o 'con_datos' (la cuenta tiene movimientos y MySQL no deja borrarla)."""
        db_user = self.get_by_id(user_id)
        if not db_user:
            return "no_existe"
        try:
            self.db.delete(db_user)
            self.db.commit()
        except IntegrityError:
            self.db.rollback()
            return "con_datos"
        return "ok"
