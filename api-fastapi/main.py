"""Kyro API — API REST con FastAPI + SQLAlchemy + MySQL (XAMPP)."""
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError  # noqa: F401  (FastAPI ya lo maneja con 422)
from fastapi.openapi.utils import get_openapi
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError

from api.v1.api import api_router
from core.database import verificar_base_de_datos

# La app Kyro es la dueña de las tablas (las crea al arrancar con `npm start`).
# Esta API solo se conecta a ellas; si faltan, explica cómo crearlas.
verificar_base_de_datos()

app = FastAPI(
    title="Kyro Music API",
    description="API REST de Kyro Music sobre la misma base MySQL de la app: usuarios con roles, autenticación JWT, géneros y canciones.",
    version="1.0.0",
)

RUTAS_PUBLICAS = {
    ("post", "/api/v1/auth/register"), ("post", "/api/v1/auth/login"),
    ("get", "/api/v1/generos/"), ("get", "/api/v1/generos/{genero_id}"),
    ("get", "/api/v1/canciones/"), ("get", "/api/v1/canciones/{cancion_id}"),
}


def custom_openapi():
    """Muestra el botón "Authorize" 🔓 en Swagger y el candado en las rutas protegidas."""
    if app.openapi_schema:
        return app.openapi_schema
    esquema = get_openapi(title=app.title, version=app.version, description=app.description, routes=app.routes)
    esquema["components"]["securitySchemes"] = {
        "Bearer": {"type": "http", "scheme": "bearer", "bearerFormat": "JWT",
                   "description": "Pega aquí el access_token que te dio /auth/login"}
    }
    for ruta, operaciones in esquema.get("paths", {}).items():
        for metodo, operacion in operaciones.items():
            if metodo in ("get", "post", "put", "patch", "delete") and (metodo, ruta) not in RUTAS_PUBLICAS:
                operacion["security"] = [{"Bearer": []}]
    app.openapi_schema = esquema
    return app.openapi_schema


app.openapi = custom_openapi

app.include_router(api_router, prefix="/api/v1")


@app.exception_handler(IntegrityError)
async def error_de_integridad(_: Request, error: IntegrityError):
    """Red de seguridad: si MySQL rechaza un dato repetido o una llave foránea, responde 409 y no 500."""
    return JSONResponse(status_code=409, content={"detail": "Operación rechazada por la base de datos (dato repetido o relacionado)."})


@app.get("/", tags=["Estado"])
def raiz():
    return {"servicio": "Kyro Music API", "estado": "ok", "documentacion": "/docs"}
