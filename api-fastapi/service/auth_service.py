from typing import Optional

from sqlalchemy.orm import Session

from core.security import verify_password
from models.user import User
from service.user_service import UserService


class AuthService:
    def __init__(self, db: Session):
        self.db = db
        self.users = UserService(db)

    def autenticar_usuario(self, email: str, password_plana: str) -> Optional[User]:
        """Valida las credenciales comparando hashes. Devuelve el usuario o None."""
        usuario = self.users.get_by_email(email)
        if not usuario or not verify_password(password_plana, usuario.hashed_password):
            return None
        return usuario
