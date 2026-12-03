from sqlalchemy import Column, Integer, String
from sqlalchemy.orm import relationship

from core.database import Base


class Genero(Base):
    """Tabla `generos` (el "1" de la relación): un género tiene muchos álbumes."""

    __tablename__ = "generos"

    id = Column("id_genero", Integer, primary_key=True, index=True, autoincrement=True)
    nombre = Column(String(60), unique=True, nullable=False)
    color = Column(String(20), nullable=False, default="#39a900")

    albumes = relationship("Album", back_populates="genero")
