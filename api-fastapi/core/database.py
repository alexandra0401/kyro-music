"""Conexión a MySQL (XAMPP) con SQLAlchemy. Usa LA MISMA base de datos que la app Kyro (por defecto `kyro`)."""
import os
import re
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import declarative_base, sessionmaker

# 1. Cargar variables: primero el .env de esta API y, si faltan datos, el .env de ../backend
#    (así la conexión a MySQL se escribe una sola vez para toda la app).
_RAIZ = Path(__file__).resolve().parent.parent
load_dotenv(_RAIZ / ".env")
load_dotenv(_RAIZ.parent / "backend" / ".env")

# 2. Datos de conexión (valores por defecto = XAMPP recién instalado)
DB_USER = os.getenv("DB_USER", "root")
DB_PASSWORD = os.getenv("DB_PASSWORD", "")
DB_HOST = os.getenv("DB_HOST", "127.0.0.1")
DB_PORT = os.getenv("DB_PORT", "3306")
DB_NAME = os.getenv("DB_NAME", "kyro")

if not re.fullmatch(r"[A-Za-z0-9_]+", DB_NAME):
    raise RuntimeError("DB_NAME solo puede tener letras, números y guion bajo (_).")

# 3. URL de conexión: mysql+pymysql = dialecto MySQL con el driver PyMySQL
SQLALCHEMY_DATABASE_URL = f"mysql+pymysql://{DB_USER}:{DB_PASSWORD}@{DB_HOST}:{DB_PORT}/{DB_NAME}?charset=utf8mb4"

# 4. Engine (pool de conexiones). Todas las sesiones trabajan en hora UTC, igual que la app Kyro.
engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    pool_pre_ping=True,
    connect_args={"init_command": "SET time_zone = '+00:00'"},
)

# 5. Cada petición usa su propia sesión
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# 6. Clase padre de los modelos
Base = declarative_base()


def verificar_base_de_datos() -> None:
    """Comprueba que MySQL responde y que la app Kyro ya creó las tablas. Si no, explica qué hacer."""
    try:
        tablas = set(inspect(engine).get_table_names())
    except Exception as error:  # noqa: BLE001
        raise RuntimeError(
            f"❌ No se pudo abrir la base '{DB_NAME}' en MySQL ({DB_HOST}:{DB_PORT}): {error.__class__.__name__}.\n"
            "   → Abre XAMPP y pulsa Start en MySQL.\n"
            "   → Si la base no existe, inicia Kyro una vez (npm start en la carpeta backend) o importa base-de-datos/kyro.sql en phpMyAdmin.\n"
            "   → Revisa DB_USER / DB_PASSWORD / DB_PORT / DB_NAME en el archivo .env."
        ) from error
    faltan = {"usuarios", "generos", "albumes", "canciones", "transacciones", "configuracion"} - tablas
    if faltan:
        raise RuntimeError(
            f"❌ A la base '{DB_NAME}' le faltan tablas de Kyro: {', '.join(sorted(faltan))}.\n"
            "   → Inicia Kyro una vez (npm start en la carpeta backend) o importa base-de-datos/kyro.sql en phpMyAdmin."
        )


def get_db():
    """Entrega una sesión a cada petición y garantiza que se cierre al terminar."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
