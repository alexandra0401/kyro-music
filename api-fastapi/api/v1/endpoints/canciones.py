from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from core.database import get_db
from core.security import require_roles
from models.user import User
from schemas.cancion import CancionCreate, CancionOut, CancionUpdate
from service.cancion_service import CancionService
from service.genero_service import GeneroService

router = APIRouter()


def _exigir_genero(db: Session, genero_id: int) -> None:
    if not GeneroService(db).get_by_id(genero_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"El género {genero_id} no existe.")


def _exigir_propietario(cancion, usuario: User) -> None:
    """Un artista solo modifica SUS canciones; el administrador, cualquiera."""
    if usuario.role != "admin" and cancion.creado_por_id != usuario.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo puedes modificar las canciones que tú subiste.")


@router.get("/", response_model=List[CancionOut])
def listar_canciones(
    genero_id: Optional[int] = Query(None, ge=1, description="Filtrar por género"),
    q: Optional[str] = Query(None, max_length=60, description="Buscar por título o artista"),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
):
    """Catálogo público, ordenado de más a menos reproducido."""
    return CancionService(db).get_all(genero_id, q, skip, limit)


@router.get("/{cancion_id}", response_model=CancionOut)
def obtener_cancion(cancion_id: int, db: Session = Depends(get_db)):
    cancion = CancionService(db).get_by_id(cancion_id)
    if not cancion:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Canción no encontrada")
    return cancion


@router.post("/", response_model=CancionOut, status_code=status.HTTP_201_CREATED)
def crear_cancion(
    nueva: CancionCreate, db: Session = Depends(get_db), usuario: User = Depends(require_roles("artista", "admin"))
):
    """Artistas y administradores suben canciones."""
    _exigir_genero(db, nueva.genero_id)
    servicio = CancionService(db)
    if servicio.get_duplicada(nueva.titulo, nueva.artista):
        raise HTTPException(status.HTTP_409_CONFLICT, "Esa canción ya existe para ese artista.")
    creada = servicio.create(nueva, creado_por_id=usuario.id)
    return servicio.get_by_id(creada.id)


@router.put("/{cancion_id}", response_model=CancionOut)
def actualizar_cancion(
    cancion_id: int,
    cambios: CancionUpdate,
    db: Session = Depends(get_db),
    usuario: User = Depends(require_roles("artista", "admin")),
):
    servicio = CancionService(db)
    cancion = servicio.get_by_id(cancion_id)
    if not cancion:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Canción no encontrada")
    _exigir_propietario(cancion, usuario)
    if cambios.genero_id:
        _exigir_genero(db, cambios.genero_id)
    titulo = cambios.titulo or cancion.titulo
    artista = cambios.artista or cancion.artista
    repetida = servicio.get_duplicada(titulo, artista)
    if repetida and repetida.id != cancion_id:
        raise HTTPException(status.HTTP_409_CONFLICT, "Esa canción ya existe para ese artista.")
    return servicio.update(cancion_id, cambios)


@router.delete("/{cancion_id}", status_code=status.HTTP_204_NO_CONTENT)
def eliminar_cancion(
    cancion_id: int, db: Session = Depends(get_db), usuario: User = Depends(require_roles("artista", "admin"))
):
    servicio = CancionService(db)
    cancion = servicio.get_by_id(cancion_id)
    if not cancion:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Canción no encontrada")
    _exigir_propietario(cancion, usuario)
    if servicio.delete(cancion_id) == "con_datos":
        raise HTTPException(status.HTTP_409_CONFLICT, "Ya fue reproducida por usuarios y su historial se conserva; no se puede borrar.")
