"""Agregador: une todos los routers para incluirlos de una sola vez en main.py."""
from fastapi import APIRouter

from api.v1.endpoints import auth, canciones, generos, users

api_router = APIRouter()
api_router.include_router(auth.router, prefix="/auth", tags=["Autenticación"])
api_router.include_router(users.router, prefix="/users", tags=["Usuarios"])
api_router.include_router(generos.router, prefix="/generos", tags=["Géneros"])
api_router.include_router(canciones.router, prefix="/canciones", tags=["Canciones"])
