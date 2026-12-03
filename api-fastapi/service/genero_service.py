from typing import List, Optional

from sqlalchemy.orm import Session

from models.album import Album
from models.genero import Genero
from schemas.genero import GeneroCreate, GeneroUpdate


class GeneroService:
    def __init__(self, db: Session):
        self.db = db

    def get_all(self) -> List[Genero]:
        return self.db.query(Genero).order_by(Genero.nombre).all()

    def get_by_id(self, genero_id: int) -> Optional[Genero]:
        return self.db.query(Genero).filter(Genero.id == genero_id).first()

    def get_by_nombre(self, nombre: str) -> Optional[Genero]:
        return self.db.query(Genero).filter(Genero.nombre == nombre).first()

    def create(self, genero_in: GeneroCreate) -> Genero:
        db_genero = Genero(**genero_in.model_dump())
        self.db.add(db_genero)
        self.db.commit()
        self.db.refresh(db_genero)
        return db_genero

    def update(self, genero_id: int, genero_in: GeneroUpdate) -> Optional[Genero]:
        db_genero = self.get_by_id(genero_id)
        if db_genero:
            for campo, valor in genero_in.model_dump(exclude_unset=True).items():
                setattr(db_genero, campo, valor)
            self.db.commit()
            self.db.refresh(db_genero)
        return db_genero

    def contar_albumes(self, genero_id: int) -> int:
        return self.db.query(Album).filter(Album.genero_id == genero_id).count()

    def delete(self, genero_id: int) -> bool:
        db_genero = self.get_by_id(genero_id)
        if not db_genero:
            return False
        self.db.delete(db_genero)
        self.db.commit()
        return True
