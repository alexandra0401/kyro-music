"""Las pruebas usan una base APARTE (kyro_api_test) con las tablas reales de Kyro (base-de-datos/kyro.sql)."""
import os
import re
from pathlib import Path

os.environ["DB_NAME"] = "kyro_api_test"
os.environ["SECRET_KEY"] = "clave-de-pruebas-0123456789abcdef0123456789abcdef"
os.environ["ACCESS_TOKEN_EXPIRE_MINUTES"] = "30"

import pymysql  # noqa: E402
from dotenv import load_dotenv  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
load_dotenv(RAIZ / ".env")
load_dotenv(RAIZ.parent / "backend" / ".env")

# Hash generado por bcryptjs (la librería de la app Node) para la contraseña "ClaveDeNode#2026"
HASH_DE_NODE = "$2a$10$S9dZk8FqzXe0k4/yezYNveKY6aMSW3Q1.aeopB7NP.V.uepsIfvWe"

_c = pymysql.connect(host=os.getenv("DB_HOST", "127.0.0.1"), port=int(os.getenv("DB_PORT", "3306")),
                     user=os.getenv("DB_USER", "root"), password=os.getenv("DB_PASSWORD", ""), autocommit=True, charset="utf8mb4")
cur = _c.cursor()
cur.execute("DROP DATABASE IF EXISTS kyro_api_test")
sql = (RAIZ.parent / "base-de-datos" / "kyro.sql").read_text(encoding="utf-8").replace("`kyro`", "`kyro_api_test`")
sql = re.sub(r"--.*", "", sql)
for sentencia in [x.strip() for x in sql.split(";") if x.strip()]:
    cur.execute(sentencia)
cur.execute("USE kyro_api_test")
cur.execute("INSERT INTO configuracion(clave, valor) VALUES ('bono_bienvenida', 20)")
for nombre, color in [("Rock", "#e53935"), ("Pop", "#ec407a"), ("Salsa", "#fb8c00")]:
    cur.execute("INSERT INTO generos(nombre, color) VALUES (%s, %s)", (nombre, color))
cur.execute("INSERT INTO albumes(id_genero, titulo) VALUES (1, 'Álbum de Rock')")
cur.execute("INSERT INTO canciones(id_album, titulo, artista, duracion) VALUES (1, 'Canción de Kyro', 'Banda', 180)")
# Cuenta creada "por la app Node": hash bcryptjs, nombre corto y correo con puntos (como las cuentas reales)
cur.execute("INSERT INTO usuarios(nombre, correo, correo_clave, password_hash, rol, saldo_monedas) VALUES "
            "('Admin', 'admin@kyro.com', 'admin@kyro.com', %s, 'admin', 7), "
            "('Luz', 'luz.mar@gmail.com', 'luzmar@gmail.com', %s, 'oyente', 12)", (HASH_DE_NODE, HASH_DE_NODE))
_c.close()

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c
