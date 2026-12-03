from sqlalchemy import Column, ForeignKey, Integer, String
from sqlalchemy.orm import relationship

from core.database import Base


class Cancion(Base):
    """Tabla `canciones` (modelo dependiente): cada canción pertenece a un álbum y, por él, a un género."""

    __tablename__ = "canciones"

    id = Column("id_cancion", Integer, primary_key=True, index=True, autoincrement=True)
    album_id = Column("id_album", Integer, ForeignKey("albumes.id_album"), nullable=False)
    titulo = Column(String(200), nullable=False, index=True)
    artista = Column(String(200), nullable=False, index=True)
    duracion = Column(Integer, nullable=False)  # en segundos
    reproducciones = Column(Integer, nullable=False, default=0)
    creado_por_id = Column("id_artista", Integer, nullable=True)  # usuario artista que la subió

    album = relationship("Album", back_populates="canciones")

    # Atajos para leer el género sin escribir un JOIN: cancion.genero.nombre
    @property
    def genero(self):
        return self.album.genero

    @property
    def genero_id(self) -> int:
        return self.album.genero_id
