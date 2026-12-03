# Kyro API (FastAPI) — la API REST de Kyro Music

Va **dentro del proyecto Kyro** (carpeta `api-fastapi/`) y usa **la misma base de datos MySQL** (`kyro`) que la app.
Una cuenta creada en la página sirve en la API y al revés (mismas contraseñas, mismo saldo, mismo rol).

```notepad .env
Kyro (Node, puerto 3000)  ──┐
                            ├──►  MySQL de XAMPP, base "kyro"  (usuarios, generos, albumes, canciones, ...)
Kyro API (FastAPI, 8000)  ──┘
```

## 1. Estructura (arquitectura del curso)

```
api-fastapi/
├── main.py                  App, candado de Swagger, manejo de errores
├── .env                     SECRET_KEY de la API (no se sube a GitHub)
├── core/
│   ├── database.py          Engine, SessionLocal, Base, get_db (lee la conexión de backend/.env)
│   ├── security.py          bcrypt, JWT, get_current_active_user, require_roles
│   └── utils.py             Huella del correo (alias de Gmail)
├── models/                  Tablas reales de Kyro: user (usuarios), genero, album, cancion, transaccion
├── schemas/                 Contratos Pydantic: user.py, genero.py, cancion.py
├── service/                 CRUD sobre la base de datos
├── api/v1/api.py            Une los routers
├── api/v1/endpoints/        auth.py, users.py, generos.py, canciones.py
└── tests/                   13 pruebas automáticas
```

## 2. Puesta en marcha (Windows + XAMPP)

1. **Una vez**, inicia Kyro (`npm start` en `backend`) para que cree la base y las tablas. (O importa `base-de-datos/kyro.sql` en phpMyAdmin.)
2. En XAMPP, MySQL debe estar en **Start**.
3. Abre una terminal en la carpeta `api-fastapi`:
   ```
   python -m venv env
   env\Scripts\activate
   pip install -r requirements.txt
   ```
4. Copia `.env.example` como `.env` y escribe tu `SECRET_KEY`. Para generar una:
   ```
   python -c "import secrets; print(secrets.token_hex(32))"
   ```
   La conexión a MySQL **no hay que repetirla**: la API la lee de `backend/.env`.
5. Arranca: `uvicorn main:app --reload`
6. Abre **http://127.0.0.1:8000/docs** (Swagger).

Kyro (puerto 3000) y la API (puerto 8000) pueden estar encendidas a la vez.

## 3. Probarla en Swagger
1. `POST /api/v1/auth/register` crea una cuenta (recibe las monedas de bienvenida) o usa una cuenta que ya tengas en Kyro.
2. Pulsa **Authorize** 🔓 y escribe tu **correo** en *username* y tu contraseña.
3. Prueba las rutas con candado 🔒. Para las de administrador entra con el administrador de Kyro.

## 4. Rutas

| Método | Ruta | Quién | Qué hace |
|---|---|---|---|
| POST | `/api/v1/auth/register` | público | Registro (solo oyente / artista) → 201, con monedas de bienvenida |
| POST | `/api/v1/auth/login` | público | Devuelve el token JWT |
| GET | `/api/v1/auth/me` | con sesión | Mis datos y mi saldo |
| GET | `/api/v1/users/` | admin, soporte | Lista de usuarios (`skip`, `limit`) |
| GET | `/api/v1/users/{id}` | yo mismo / admin / soporte | Un usuario |
| POST | `/api/v1/users/` | admin | Crea usuario con cualquier rol |
| PUT | `/api/v1/users/{id}` | yo mismo / admin | Cambia solo los campos enviados (solo admin cambia rol y estado) |
| DELETE | `/api/v1/users/{id}` | admin | Borra una cuenta sin historial; si ya tiene movimientos → 409 (se desactiva con `is_active: false`) |
| GET | `/api/v1/generos/` · `/{id}` | público | Géneros |
| POST / PUT / DELETE | `/api/v1/generos/…` | admin | CRUD; no deja borrar un género con álbumes (409) |
| GET | `/api/v1/canciones/` | público | Catálogo; filtros `genero_id`, `q`, `skip`, `limit` |
| GET | `/api/v1/canciones/{id}` | público | Una canción con su género |
| POST | `/api/v1/canciones/` | artista, admin | Sube canción (queda en el álbum "Sencillos de la comunidad" de su género) |
| PUT / DELETE | `/api/v1/canciones/{id}` | dueño o admin | Un artista solo toca sus canciones; si ya fue reproducida no se borra (409) |

Códigos usados: 200, 201, 204, 400, 401 (sin token), 403 (sin permiso), 404, 409 (repetido/relacionado), 422 (datos inválidos).

## 5. Cómo se conecta con el resto de Kyro
- **Contraseñas:** bcrypt, igual que la app → una cuenta sirve en los dos lados. (El curso usa PBKDF2; aquí se usa bcrypt para no romper las cuentas de Kyro.)
- **Nombre:** `username` es el nombre de la cuenta (5–15 caracteres al registrar). Las cuentas viejas con nombres más largos o cortos siguen funcionando.
- **Alias de Gmail:** `ana.p+x@gmail.com` y `anap@gmail.com` son la misma cuenta, como en la página.
- **Monedas:** la API muestra el saldo pero **no** lo modifica ni suma reproducciones: eso lo hace solo la app, que cobra las monedas. Así nadie se salta la economía de Kyro.
- **Administrador:** la API exige el rol `admin` en el token. (La página además pide su código de acceso de 30 minutos; la API no.)
- **Sesiones:** el token de la API es independiente del de la página (cada una tiene su propia clave secreta).

## 6. Dónde está cada tema del curso

| Tema | Dónde verlo |
|---|---|
| Modelos Pydantic (Base, Create, Update, Out) | `schemas/user.py`: correo válido, usuario 5–15, rol por defecto, clave mín. 10 con ejemplo, `UserOut` sin contraseña con `id` y `created_at` |
| Enrutamiento modular | `api/v1/api.py` y `api/v1/endpoints/` |
| Capa Service | `service/` |
| ORM: Engine y Session | `core/database.py` |
| Tablas relacionadas (FK + relationship) | `models/genero.py` → `album.py` → `cancion.py` |
| JWT, autenticación y autorización | `core/security.py` (`create_access_token`, `get_current_active_user`, `require_roles`) |
| Candado en Swagger | `custom_openapi()` en `main.py` |

> En el ejercicio de usuarios el rol por defecto es `"aprendiz"`; aquí es `"oyente"` porque es un rol de Kyro. Si tu instructor exige `"aprendiz"`, cámbialo en `UserBase.role` (`schemas/user.py`) y añádelo a la lista `Rol`; además la base de Kyro solo acepta los 5 roles actuales (`ck_usuarios_rol` en `schema.sql`).

## 7. Pruebas automáticas
```
python -m pytest -q
```
Crean una base aparte (`kyro_api_test`) con las tablas reales de Kyro y la borran al empezar; no tocan tus datos.

## 8. Seguridad
- La contraseña nunca se devuelve ni se guarda en texto plano. El token vence a los 30 minutos (`ACCESS_TOKEN_EXPIRE_MINUTES`).
- Sin una `SECRET_KEY` propia la API se niega a arrancar. El `.env` nunca se sube a GitHub.
- Nadie puede registrarse como administrador, soporte o finanzas.
- Al publicarla en internet usa **HTTPS**.
