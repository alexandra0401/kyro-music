from typing import Optional

from pydantic import BaseModel, ConfigDict, Field

from schemas.genero import GeneroOut


class CancionBase(BaseModel):
    titulo: str = Field(..., min_length=1, max_length=200, examples=["Mi canción"])
    artista: str = Field(..., min_length=1, max_length=200, examples=["Ana Beltrán"])
    duracion: int = Field(..., ge=10, le=3600, description="Duración en segundos (10 a 3600)", examples=[215])
    genero_id: int = Field(..., ge=1, description="Llave foránea: id del género", examples=[1])


class CancionCreate(CancionBase):
    pass


class CancionUpdate(BaseModel):
    titulo: Optional[str] = Field(None, min_length=1, max_length=200)
    artista: Optional[str] = Field(None, min_length=1, max_length=200)
    duracion: Optional[int] = Field(None, ge=10, le=3600)
    genero_id: Optional[int] = Field(None, ge=1)


class CancionOut(CancionBase):
    id: int
    reproducciones: int
    creado_por_id: Optional[int] = None
    genero: GeneroOut  # gracias a las relaciones, la respuesta trae el género completo

    model_config = ConfigDict(from_attributes=True)
