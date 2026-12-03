from typing import List, Optional

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from models.album import Album
from models.cancion import Cancion
from models.genero import Genero
from schemas.cancion import CancionCreate, CancionUpdate

ALBUM_COMUNIDAD = "Sencillos de la comunidad"


class CancionService:
    def __init__(self, db: Session):
        self.db = db

    def _consulta(self):
        return self.db.query(Cancion).options(joinedload(Cancion.album).joinedload(Album.genero))

    def get_all(self, genero_id: Optional[int] = None, q: Optional[str] = None, skip: int = 0, limit: int = 50) -> List[Cancion]:
        consulta = self._consulta()
        if genero_id:
            consulta = consulta.join(Album, Cancion.album_id == Album.id).filter(Album.genero_id == genero_id)
        if q:
            consulta = consulta.filter(Cancion.titulo.contains(q, autoescape=True) | Cancion.artista.contains(q, autoescape=True))
        return consulta.order_by(Cancion.reproducciones.desc(), Cancion.id).offset(skip).limit(limit).all()

    def get_by_id(self, cancion_id: int) -> Optional[Cancion]:
        return self._consulta().filter(Cancion.id == cancion_id).first()

    def get_duplicada(self, titulo: str, artista: str) -> Optional[Cancion]:
        return self.db.query(Cancion).filter(Cancion.titulo == titulo, Cancion.artista == artista).first()

    def _album_para(self, genero_id: int) -> Album:
        """Cada género tiene un álbum 'Sencillos de la comunidad' donde caen las canciones subidas por la API."""
        album = self.db.query(Album).filter(Album.genero_id == genero_id, Album.titulo == ALBUM_COMUNIDAD).first()
        if not album:
            album = Album(genero_id=genero_id, titulo=ALBUM_COMUNIDAD)
            self.db.add(album)
            self.db.flush()
        return album

    def create(self, cancion_in: CancionCreate, creado_por_id: Optional[int] = None) -> Cancion:
        datos = cancion_in.model_dump(exclude={"genero_id"})
        album = self._album_para(cancion_in.genero_id)
        db_cancion = Cancion(**datos, album_id=album.id, creado_por_id=creado_por_id)
        self.db.add(db_cancion)
        self.db.commit()
        return self.get_by_id(db_cancion.id)

    def update(self, cancion_id: int, cancion_in: CancionUpdate) -> Optional[Cancion]:
        db_cancion = self.get_by_id(cancion_id)
        if not db_cancion:
            return None
        cambios = cancion_in.model_dump(exclude_unset=True)
        genero_id = cambios.pop("genero_id", None)
        if genero_id:
            db_cancion.album_id = self._album_para(genero_id).id
        for campo, valor in cambios.items():
            setattr(db_cancion, campo, valor)
        self.db.commit()
        self.db.expire_all()
        return self.get_by_id(cancion_id)

    def delete(self, cancion_id: int) -> str:
        """'ok', 'no_existe' o 'con_datos' (alguien ya la reprodujo y MySQL conserva ese historial)."""
        db_cancion = self.get_by_id(cancion_id)
        if not db_cancion:
            return "no_existe"
        try:
            self.db.delete(db_cancion)
            self.db.commit()
        except IntegrityError:
            self.db.rollback()
            return "con_datos"
        return "ok"
