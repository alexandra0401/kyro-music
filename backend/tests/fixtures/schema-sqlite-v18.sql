PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;


CREATE TABLE IF NOT EXISTS usuarios (
  id_usuario     INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre         TEXT    NOT NULL,
  correo         TEXT    NOT NULL UNIQUE,
  celular        TEXT,
  cuenta_cifrada TEXT,
  cuenta_ultimos TEXT,
  google_sub     TEXT,
  password_hash  TEXT    NOT NULL,
  rol            TEXT    NOT NULL DEFAULT 'oyente' CHECK (rol IN ('oyente', 'artista', 'soporte', 'finanzas', 'admin')),
  saldo_monedas  INTEGER NOT NULL DEFAULT 0 CHECK (saldo_monedas >= 0),
  ultimo_bono    TEXT,
  activo         INTEGER NOT NULL DEFAULT 1
);


CREATE TABLE IF NOT EXISTS generos (
  id_genero  INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre     TEXT NOT NULL UNIQUE,
  color      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS albumes (
  id_album   INTEGER PRIMARY KEY AUTOINCREMENT,
  id_genero  INTEGER NOT NULL REFERENCES generos,
  titulo     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS canciones (
  id_cancion      INTEGER PRIMARY KEY AUTOINCREMENT,
  id_album        INTEGER NOT NULL REFERENCES albumes,
  titulo          TEXT    NOT NULL,
  artista         TEXT    NOT NULL,
  duracion        INTEGER NOT NULL,
  reproducciones  INTEGER NOT NULL DEFAULT 0,
  id_artista      INTEGER,
  archivo_audio   TEXT,
  fuente          TEXT,
  id_externo      TEXT,
  url_audio_externa TEXT,
  enlace_externo  TEXT
);


CREATE TABLE IF NOT EXISTS transacciones (
  id_transaccion  INTEGER PRIMARY KEY AUTOINCREMENT,
  id_usuario      INTEGER NOT NULL REFERENCES usuarios,
  tipo            TEXT NOT NULL CHECK (tipo IN ('BIENVENIDA', 'DIARIA', 'REPRODUCCION', 'JUEGO', 'COMPRA')),
  monto_monedas   INTEGER NOT NULL,
  motivo          TEXT NOT NULL,
  referencia      TEXT UNIQUE,
  fecha           TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reproducciones (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  id_usuario  INTEGER NOT NULL,
  id_cancion  INTEGER NOT NULL REFERENCES canciones,
  referencia  TEXT    NOT NULL UNIQUE,
  fecha       TEXT    NOT NULL DEFAULT (datetime('now'))
);


CREATE TABLE IF NOT EXISTS paquetes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  monedas     INTEGER NOT NULL,
  precio_cop  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS pagos (
  referencia   TEXT PRIMARY KEY,
  id_usuario   INTEGER NOT NULL,
  id_paquete   INTEGER NOT NULL REFERENCES paquetes,
  monto_cop    INTEGER NOT NULL,
  estado       TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'APROBADO', 'RECHAZADO', 'CANCELADO')),
  id_pasarela  TEXT,
  metodo       TEXT,
  fecha        TEXT NOT NULL DEFAULT (datetime('now'))
);


CREATE TABLE IF NOT EXISTS partidas (
  id           TEXT PRIMARY KEY,
  id_usuario   INTEGER NOT NULL,
  nivel        TEXT    NOT NULL,
  tablero      TEXT    NOT NULL,
  encontradas  TEXT    NOT NULL DEFAULT '[]',
  abierta      INTEGER,
  intentos     INTEGER NOT NULL DEFAULT 0,
  inicio       INTEGER NOT NULL,
  estado       TEXT    NOT NULL DEFAULT 'EN_CURSO',
  premio       INTEGER
);

CREATE TABLE IF NOT EXISTS ganancias_juego (
  id_usuario  INTEGER NOT NULL,
  fecha       TEXT    NOT NULL,
  monedas     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (id_usuario, fecha)
);


CREATE TABLE IF NOT EXISTS configuracion (
  clave  TEXT PRIMARY KEY,
  valor  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tokens_revocados (
  jti TEXT PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS reset_tokens (
  hash        TEXT PRIMARY KEY,
  id_usuario  INTEGER NOT NULL,
  expira      INTEGER NOT NULL
);


CREATE TABLE IF NOT EXISTS auditoria (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  id_usuario  INTEGER NOT NULL,
  accion      TEXT    NOT NULL,
  detalle     TEXT,
  fecha       TEXT    NOT NULL DEFAULT (datetime('now'))
);
