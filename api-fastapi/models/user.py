from sqlalchemy import Boolean, Column, DateTime, Integer, String, text

from core.database import Base


class User(Base):
    """Tabla `usuarios` de Kyro. Los nombres de Python siguen el curso; el primer argumento de Column es la columna real."""

    __tablename__ = "usuarios"

    id = Column("id_usuario", Integer, primary_key=True, index=True, autoincrement=True)
    username = Column("nombre", String(120), nullable=False)
    email = Column("correo", String(254), unique=True, nullable=False)
    email_key = Column("correo_clave", String(254), unique=True)  # huella del correo (alias de Gmail = misma cuenta)
    celular = Column(String(10), unique=True)
    # Nunca se guarda la contraseña: solo su hash bcrypt (el mismo formato que usa la app Kyro).
    hashed_password = Column("password_hash", String(100), nullable=False)
    role = Column("rol", String(10), nullable=False, default="oyente")
    saldo_monedas = Column(Integer, nullable=False, default=0)
    ultimo_bono = Column(String(10))
    is_active = Column("activo", Boolean, nullable=False, default=True)
    # La fecha la pone MySQL (CURRENT_TIMESTAMP en hora UTC)
    created_at = Column("creado", DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP"))
