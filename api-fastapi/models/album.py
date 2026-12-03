from sqlalchemy import Column, ForeignKey, Integer, String
from sqlalchemy.orm import relationship

from core.database import Base


class Album(Base):
    """Tabla `albumes`: une canciones con géneros (género 1 → N álbumes 1 → N canciones)."""

    __tablename__ = "albumes"

    id = Column("id_album", Integer, primary_key=True, autoincrement=True)
    genero_id = Column("id_genero", Integer, ForeignKey("generos.id_genero"), nullable=False)
    titulo = Column(String(150), nullable=False)

    genero = relationship("Genero", back_populates="albumes")
    canciones = relationship("Cancion", back_populates="album")
