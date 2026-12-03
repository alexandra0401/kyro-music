CREATE TABLE IF NOT EXISTS usuarios (
  id_usuario     INT AUTO_INCREMENT PRIMARY KEY,
  nombre         VARCHAR(120) NOT NULL,
  correo         VARCHAR(254) NOT NULL UNIQUE,
  correo_clave   VARCHAR(254) UNIQUE,
  celular        VARCHAR(10) UNIQUE,
  cuenta_cifrada TEXT,
  cuenta_ultimos VARCHAR(4),
  google_sub     VARCHAR(64) UNIQUE,
  password_hash  VARCHAR(100) NOT NULL,
  rol            VARCHAR(10) NOT NULL DEFAULT 'oyente',
  saldo_monedas  INT NOT NULL DEFAULT 0,
  ultimo_bono    VARCHAR(10),
  activo         TINYINT NOT NULL DEFAULT 1,
  creado         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ck_usuarios_rol CHECK (rol IN ('oyente', 'artista', 'soporte', 'finanzas', 'admin')),
  CONSTRAINT ck_usuarios_saldo CHECK (saldo_monedas >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS generos (
  id_genero  INT AUTO_INCREMENT PRIMARY KEY,
  nombre     VARCHAR(60) NOT NULL UNIQUE,
  color      VARCHAR(20) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS albumes (
  id_album   INT AUTO_INCREMENT PRIMARY KEY,
  id_genero  INT NOT NULL,
  titulo     VARCHAR(150) NOT NULL,
  FOREIGN KEY (id_genero) REFERENCES generos(id_genero)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS canciones (
  id_cancion         INT AUTO_INCREMENT PRIMARY KEY,
  id_album           INT NOT NULL,
  titulo             VARCHAR(200) NOT NULL,
  artista            VARCHAR(200) NOT NULL,
  duracion           INT NOT NULL,
  reproducciones     INT NOT NULL DEFAULT 0,
  id_artista         INT NULL,
  archivo_audio      VARCHAR(255) NULL,
  fuente             VARCHAR(20) NULL,
  id_externo         VARCHAR(64) NULL,
  url_audio_externa  TEXT NULL,
  enlace_externo     TEXT NULL,
  FOREIGN KEY (id_album) REFERENCES albumes(id_album),
  UNIQUE KEY idx_canciones_externa (fuente, id_externo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS transacciones (
  id_transaccion  INT AUTO_INCREMENT PRIMARY KEY,
  id_usuario      INT NOT NULL,
  tipo            VARCHAR(15) NOT NULL,
  monto_monedas   INT NOT NULL,
  motivo          VARCHAR(255) NOT NULL,
  referencia      VARCHAR(100) UNIQUE,
  fecha           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario),
  CONSTRAINT ck_transacciones_tipo CHECK (tipo IN ('BIENVENIDA', 'DIARIA', 'REPRODUCCION', 'JUEGO', 'COMPRA'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reproducciones (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  id_usuario  INT NOT NULL,
  id_cancion  INT NOT NULL,
  referencia  VARCHAR(100) NOT NULL UNIQUE,
  fecha       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (id_cancion) REFERENCES canciones(id_cancion)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS paquetes (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  monedas     INT NOT NULL,
  precio_cop  INT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pagos (
  referencia   VARCHAR(100) PRIMARY KEY,
  id_usuario   INT NOT NULL,
  id_paquete   INT NOT NULL,
  monto_cop    INT NOT NULL,
  estado       VARCHAR(10) NOT NULL DEFAULT 'PENDIENTE',
  id_pasarela  VARCHAR(100),
  metodo       VARCHAR(10),
  fecha        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (id_paquete) REFERENCES paquetes(id),
  CONSTRAINT ck_pagos_estado CHECK (estado IN ('PENDIENTE', 'APROBADO', 'RECHAZADO', 'CANCELADO'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS partidas (
  id           VARCHAR(40) PRIMARY KEY,
  id_usuario   INT NOT NULL,
  nivel        VARCHAR(10) NOT NULL,
  tablero      TEXT NOT NULL,
  encontradas  TEXT NOT NULL,
  abierta      INT NULL,
  intentos     INT NOT NULL DEFAULT 0,
  inicio       BIGINT NOT NULL,
  estado       VARCHAR(10) NOT NULL DEFAULT 'EN_CURSO',
  premio       INT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ganancias_juego (
  id_usuario  INT NOT NULL,
  fecha       VARCHAR(10) NOT NULL,
  monedas     INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id_usuario, fecha)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS configuracion (
  clave  VARCHAR(40) PRIMARY KEY,
  valor  INT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tokens_revocados (
  jti VARCHAR(64) PRIMARY KEY
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reset_tokens (
  hash        VARCHAR(64) PRIMARY KEY,
  id_usuario  INT NOT NULL,
  expira      BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS auditoria (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  id_usuario  INT NOT NULL,
  accion      VARCHAR(40) NOT NULL,
  detalle     TEXT,
  fecha       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
