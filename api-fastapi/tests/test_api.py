import pytest

API = "/api/v1"
CLAVE = "MiClaveSegura#2026"
CLAVE_NODE = "ClaveDeNode#2026"


def registrar(client, correo, usuario, rol="oyente", clave=CLAVE):
    return client.post(f"{API}/auth/register", json={"email": correo, "username": usuario, "password": clave, "role": rol})


def token(client, correo, clave=CLAVE):
    r = client.post(f"{API}/auth/login", data={"username": correo, "password": clave})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="module")
def admin(client):
    return token(client, "admin@kyro.com", CLAVE_NODE)


def test_raiz_y_docs(client):
    assert client.get("/").json()["estado"] == "ok"
    esquema = client.get("/openapi.json").json()
    assert "Bearer" in esquema["components"]["securitySchemes"]
    assert "security" not in esquema["paths"][f"{API}/auth/login"]["post"]
    assert esquema["paths"][f"{API}/users/"]["get"]["security"] == [{"Bearer": []}]


def test_registro_valida_el_contrato(client):
    assert registrar(client, "no-es-correo", "ana_music").status_code == 422
    assert registrar(client, "a@gmail.com", "abcd").status_code == 422            # usuario < 5
    assert registrar(client, "a@gmail.com", "x" * 16).status_code == 422          # usuario > 15
    assert registrar(client, "a@gmail.com", "ana_music", clave="corta").status_code == 422  # clave < 10
    assert registrar(client, "a@gmail.com", "ana_music", rol="superman").status_code == 422


def test_registro_ok_no_expone_la_clave(client):
    r = registrar(client, "Ana@Gmail.com", "ana_music")
    assert r.status_code == 201
    cuerpo = r.json()
    assert cuerpo["role"] == "oyente" and cuerpo["id"] and cuerpo["created_at"]
    assert "password" not in cuerpo and "hashed_password" not in cuerpo
    assert cuerpo["email"] == "ana@gmail.com"


def test_cuentas_de_la_app_node_funcionan_aqui(client):
    """Las cuentas creadas por la app Node (hash bcryptjs, nombre corto, correo con puntos) entran por la API."""
    h = token(client, "luz.mar@gmail.com", CLAVE_NODE)
    yo = client.get(f"{API}/auth/me", headers=h).json()
    assert yo["username"] == "Luz" and yo["saldo_monedas"] == 12 and yo["created_at"].endswith(("Z", "+00:00"))
    token(client, "LuzMar+kyro@gmail.com", CLAVE_NODE)  # alias de Gmail = la misma cuenta
    assert registrar(client, "l.u.z.mar@gmail.com", "luz_nueva").status_code == 409  # no se duplica la cuenta


def test_registro_da_bono_y_deja_movimiento(client):
    r = registrar(client, "bono@gmail.com", "bono_user")
    assert r.status_code == 201 and r.json()["saldo_monedas"] == 20
    import os, pymysql
    c = pymysql.connect(host=os.getenv("DB_HOST", "127.0.0.1"), port=int(os.getenv("DB_PORT", "3306")), user=os.getenv("DB_USER", "root"),
                        password=os.getenv("DB_PASSWORD", ""), database="kyro_api_test")
    cur = c.cursor()
    cur.execute("SELECT tipo, monto_monedas FROM transacciones WHERE id_usuario = %s", (r.json()["id"],))
    assert cur.fetchall() == (("BIENVENIDA", 20),)
    cur.execute("SELECT password_hash FROM usuarios WHERE id_usuario = %s", (r.json()["id"],))
    assert cur.fetchone()[0].startswith("$2")  # bcrypt
    c.close()


def test_rol_por_defecto_es_oyente(client):
    r = client.post(f"{API}/auth/register", json={"email": "def@gmail.com", "username": "defecto1", "password": CLAVE})
    assert r.status_code == 201 and r.json()["role"] == "oyente"


def test_no_se_puede_registrar_como_admin(client):
    assert registrar(client, "mal@gmail.com", "malicioso", rol="admin").status_code == 403
    assert registrar(client, "mal@gmail.com", "malicioso", rol="finanzas").status_code == 403


def test_duplicados_409(client):
    assert registrar(client, "ana@gmail.com", "otro_nombre").status_code == 409
    assert registrar(client, "ana2@gmail.com", "ana_music", clave=CLAVE).status_code == 201  # el nombre puede repetirse
    assert registrar(client, "ana2@gmail.com", "ana_music").status_code == 409


def test_login_y_me(client):
    h = token(client, "ana@gmail.com")
    assert client.get(f"{API}/auth/me", headers=h).json()["username"] == "ana_music"
    assert client.post(f"{API}/auth/login", data={"username": "ana@gmail.com", "password": "incorrecta123"}).status_code == 401
    assert client.post(f"{API}/auth/login", data={"username": "nadie@gmail.com", "password": CLAVE}).status_code == 401


def test_rutas_protegidas_sin_token_o_con_token_falso(client):
    assert client.get(f"{API}/auth/me").status_code == 401
    assert client.get(f"{API}/auth/me", headers={"Authorization": "Bearer falso.falso.falso"}).status_code == 401


def test_crud_usuarios_y_permisos(client, admin):
    ana = token(client, "ana@gmail.com")
    assert client.get(f"{API}/users/", headers=ana).status_code == 403        # un oyente no lista usuarios
    lista = client.get(f"{API}/users/", headers=admin)
    assert lista.status_code == 200 and all("hashed_password" not in u for u in lista.json())
    id_ana = client.get(f"{API}/auth/me", headers=ana).json()["id"]
    assert client.get(f"{API}/users/{id_ana}", headers=ana).status_code == 200  # su propia cuenta
    assert client.get(f"{API}/users/1", headers=ana).status_code == 403         # la de otro, no
    # actualización parcial propia
    r = client.put(f"{API}/users/{id_ana}", json={"username": "ana_nueva"}, headers=ana)
    assert r.status_code == 200 and r.json()["username"] == "ana_nueva" and r.json()["email"] == "ana@gmail.com"
    # no puede subirse el rol
    assert client.put(f"{API}/users/{id_ana}", json={"role": "admin"}, headers=ana).status_code == 403
    # el admin sí cambia roles y crea usuarios
    assert client.put(f"{API}/users/{id_ana}", json={"role": "artista"}, headers=admin).json()["role"] == "artista"
    nuevo = client.post(f"{API}/users/", json={"email": "fin@kyro.com", "username": "finanzas1", "password": CLAVE, "role": "finanzas"}, headers=admin)
    assert nuevo.status_code == 201 and nuevo.json()["role"] == "finanzas"
    # cambio de contraseña: la nueva funciona y la vieja no
    assert client.put(f"{API}/users/{id_ana}", json={"password": "NuevaClave#2027"}, headers=admin).status_code == 200
    assert client.post(f"{API}/auth/login", data={"username": "ana@gmail.com", "password": CLAVE}).status_code == 401
    token(client, "ana@gmail.com", "NuevaClave#2027")
    # eliminar: una cuenta nueva por el admin no tiene movimientos de monedas → se borra
    r409 = client.delete(f"{API}/users/{id_ana}", headers=admin)
    assert r409.status_code == 409 and "Desactívala" in r409.json()["detail"]   # Ana tiene el bono de bienvenida
    assert client.put(f"{API}/users/{id_ana}", json={"is_active": False}, headers=admin).json()["is_active"] is False
    assert client.post(f"{API}/auth/login", data={"username": "ana@gmail.com", "password": "NuevaClave#2027"}).status_code == 400
    assert client.put(f"{API}/users/{id_ana}", json={"is_active": True}, headers=admin).json()["is_active"] is True
    assert client.get(f"{API}/users/9999", headers=admin).status_code == 404
    assert client.delete(f"{API}/users/9999", headers=admin).status_code == 404
    assert client.delete(f"{API}/users/1", headers=admin).status_code == 400    # no se borra a sí mismo


def test_generos_crud_y_permisos(client, admin):
    assert len(client.get(f"{API}/generos/").json()) >= 3                       # público
    ana = token(client, "ana@gmail.com", "NuevaClave#2027")
    assert client.post(f"{API}/generos/", json={"nombre": "Folk"}, headers=ana).status_code == 403
    r = client.post(f"{API}/generos/", json={"nombre": "Folk", "color": "#112233"}, headers=admin)
    assert r.status_code == 201
    assert client.post(f"{API}/generos/", json={"nombre": "Folk"}, headers=admin).status_code == 409
    assert client.post(f"{API}/generos/", json={"nombre": "Mal", "color": "rojo"}, headers=admin).status_code == 422
    gid = r.json()["id"]
    assert client.put(f"{API}/generos/{gid}", json={"color": "#445566"}, headers=admin).json()["color"] == "#445566"
    assert client.delete(f"{API}/generos/{gid}", headers=admin).status_code == 204
    assert client.get(f"{API}/generos/{gid}").status_code == 404


def test_canciones_relacion_y_propiedad(client, admin):
    ana = token(client, "ana@gmail.com", "NuevaClave#2027")                      # ya es 'artista'
    oyente = token(client, "def@gmail.com")
    gid = client.get(f"{API}/generos/").json()[0]["id"]
    datos = {"titulo": "Mi canción", "artista": "Ana", "duracion": 200, "genero_id": gid}

    assert client.post(f"{API}/canciones/", json=datos).status_code == 401       # sin token
    assert client.post(f"{API}/canciones/", json=datos, headers=oyente).status_code == 403
    assert client.post(f"{API}/canciones/", json={**datos, "genero_id": 9999}, headers=ana).status_code == 404
    assert client.post(f"{API}/canciones/", json={**datos, "duracion": 5}, headers=ana).status_code == 422

    r = client.post(f"{API}/canciones/", json=datos, headers=ana)
    assert r.status_code == 201
    c = r.json()
    assert c["genero"]["id"] == gid and c["genero"]["nombre"] and c["creado_por_id"]  # relación virtual
    assert client.post(f"{API}/canciones/", json=datos, headers=ana).status_code == 409  # duplicada

    # lectura pública con filtros
    assert client.get(f"{API}/canciones/{c['id']}").json()["titulo"] == "Mi canción"
    assert any(x["id"] == c["id"] for x in client.get(f"{API}/canciones/?genero_id={gid}&q=Mi").json())
    assert client.get(f"{API}/canciones/?limit=0").status_code == 422

    # la API NO regala reproducciones: el contador solo sube desde la app (que cobra las monedas)
    assert client.post(f"{API}/canciones/{c['id']}/reproducir", headers=oyente).status_code == 404
    assert client.get(f"{API}/canciones/{c['id']}").json()["reproducciones"] == 0
    # cambiar de género mueve la canción a otro álbum
    otro_g = client.get(f"{API}/generos/").json()[-1]["id"]
    assert client.put(f"{API}/canciones/{c['id']}", json={"genero_id": otro_g}, headers=ana).json()["genero"]["id"] == otro_g
    assert client.put(f"{API}/canciones/{c['id']}", json={"genero_id": gid}, headers=ana).json()["genero"]["id"] == gid

    # otro artista no puede tocarla; el admin sí
    otro = registrar(client, "otro@gmail.com", "otro_artista", rol="artista")
    assert otro.status_code == 201
    h_otro = token(client, "otro@gmail.com")
    assert client.put(f"{API}/canciones/{c['id']}", json={"titulo": "Robada"}, headers=h_otro).status_code == 403
    assert client.delete(f"{API}/canciones/{c['id']}", headers=h_otro).status_code == 403
    assert client.put(f"{API}/canciones/{c['id']}", json={"titulo": "Editada"}, headers=ana).json()["titulo"] == "Editada"

    # integridad: un género con canciones no se puede borrar
    assert client.delete(f"{API}/generos/{gid}", headers=admin).status_code == 409
    assert client.delete(f"{API}/canciones/{c['id']}", headers=admin).status_code == 204
    assert client.get(f"{API}/canciones/{c['id']}").status_code == 404
