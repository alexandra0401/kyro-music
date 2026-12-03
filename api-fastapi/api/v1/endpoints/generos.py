from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from core.database import get_db
from core.security import require_roles
from models.user import User
from schemas.genero import GeneroCreate, GeneroOut, GeneroUpdate
from service.genero_service import GeneroService

router = APIRouter()


@router.get("/", response_model=List[GeneroOut])
def listar_generos(db: Session = Depends(get_db)):
    """Lista pública de géneros musicales."""
    return GeneroService(db).get_all()


@router.get("/{genero_id}", response_model=GeneroOut)
def obtener_genero(genero_id: int, db: Session = Depends(get_db)):
    genero = GeneroService(db).get_by_id(genero_id)
    if not genero:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Género no encontrado")
    return genero


@router.post("/", response_model=GeneroOut, status_code=status.HTTP_201_CREATED)
def crear_genero(nuevo: GeneroCreate, db: Session = Depends(get_db), _: User = Depends(require_roles("admin"))):
    servicio = GeneroService(db)
    if servicio.get_by_nombre(nuevo.nombre):
        raise HTTPException(status.HTTP_409_CONFLICT, "Ya existe un género con ese nombre.")
    return servicio.create(nuevo)


@router.put("/{genero_id}", response_model=GeneroOut)
def actualizar_genero(
    genero_id: int, cambios: GeneroUpdate, db: Session = Depends(get_db), _: User = Depends(require_roles("admin"))
):
    servicio = GeneroService(db)
    if cambios.nombre:
        otro = servicio.get_by_nombre(cambios.nombre)
        if otro and otro.id != genero_id:
            raise HTTPException(status.HTTP_409_CONFLICT, "Ya existe un género con ese nombre.")
    genero = servicio.update(genero_id, cambios)
    if not genero:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Género no encontrado")
    return genero


@router.delete("/{genero_id}", status_code=status.HTTP_204_NO_CONTENT)
def eliminar_genero(genero_id: int, db: Session = Depends(get_db), _: User = Depends(require_roles("admin"))):
    servicio = GeneroService(db)
    if not servicio.get_by_id(genero_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Género no encontrado")
    total = servicio.contar_albumes(genero_id)
    if total:
        raise HTTPException(status.HTTP_409_CONFLICT, f"No se puede eliminar: el género tiene {total} álbum(es) con canciones.")
    servicio.delete(genero_id)
