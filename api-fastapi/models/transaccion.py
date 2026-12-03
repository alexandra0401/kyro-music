from sqlalchemy import Column, ForeignKey, Integer, String

from core.database import Base


class Transaccion(Base):
    """Tabla `transacciones`: libro de movimientos de monedas (aquí solo se usa para la bienvenida)."""

    __tablename__ = "transacciones"

    id = Column("id_transaccion", Integer, primary_key=True, autoincrement=True)
    id_usuario = Column(Integer, ForeignKey("usuarios.id_usuario"), nullable=False)
    tipo = Column(String(15), nullable=False)
    monto_monedas = Column(Integer, nullable=False)
    motivo = Column(String(255), nullable=False)
    referencia = Column(String(100), unique=True)
