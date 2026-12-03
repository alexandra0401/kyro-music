const bcrypt = require('bcryptjs');
const db = require('./conexion');
const config = require('../config');
const { hoy, correoClave } = require('../utils/ayudas');

async function cargarDatosIniciales() {

  if (await db.prepare('SELECT 1 x FROM configuracion LIMIT 1').get()) return;

  const ajustes = {
    bono_bienvenida: 20, 
    bono_diario: 1,      
    costo_cancion: 1,   
    tope_diario: 6,     
    premio_facil: 2,
    premio_medio: 4,
    premio_dificil: 6,
  };
  for (const [clave, valor] of Object.entries(ajustes)) {
    await db.prepare('INSERT INTO configuracion VALUES(?,?)').run(clave, valor);
  }

  const generos = [
    ['Rock', '#8b2a2e'],
    ['Pop', '#c14b7b'],
    ['Urbano', '#d98a1f'],
    ['Electrónica', '#229c91'],
  ];
  for (const g of generos) await db.prepare('INSERT INTO generos(nombre, color) VALUES(?,?)').run(...g);

  const albumes = [
    [1, 'Noches de Neón'],
    [2, 'After Hours'],    
    [3, 'Calle Vieja'],    
    [4, 'Pulso Digital'],  
    [2, "Harry's Dial"], 
  ];
  for (const a of albumes) await db.prepare('INSERT INTO albumes(id_genero, titulo) VALUES(?,?)').run(...a);

  const canciones = [
    ['Blinding Lights', 'The Weeknd', 2, 200, 120],
    ['Stay', 'The Kid LAROI', 2, 141, 90],
    ['As It Was', 'Harry Styles', 5, 167, 60],
    ['Rueda Libre', 'Los Faroles', 1, 215, 30],
    ['Humo y Cuero', 'Cuarto Oscuro', 1, 189, 25],
    ['Madrugada', 'Kali Ruiz', 3, 176, 40],
    ['Barrio Alto', 'Don Zeta', 3, 198, 22],
    ['Cobre', 'Pulso', 4, 224, 18],
    ['Fase 2', 'Orbital Sur', 4, 205, 15],
  ];
  for (const c of canciones) {
    await db.prepare(
      'INSERT INTO canciones(titulo, artista, id_album, duracion, reproducciones) VALUES(?,?,?,?,?)'
    ).run(...c);
  }


  const paquetes = [
    [10, 5000],
    [25, 10000],
    [60, 20000],
  ];
  for (const p of paquetes) await db.prepare('INSERT INTO paquetes(monedas, precio_cop) VALUES(?,?)').run(...p);

  await db.prepare(
    "INSERT INTO usuarios(nombre, correo, correo_clave, password_hash, rol, ultimo_bono, creado) VALUES('Administrador', ?, ?, ?, 'admin', ?, UTC_TIMESTAMP())"
  ).run(config.ADMIN_EMAIL, correoClave(config.ADMIN_EMAIL), bcrypt.hashSync(config.ADMIN_PASSWORD, 10), hoy());
}

const GENEROS_ADICIONALES = [
  ['Rap', '#6b4fa0'],
  ['Hip Hop', '#4f7a2a'],
  ['Jazz', '#2a5d9f'],
  ['Reggae', '#b5832a'],
  ['Clásica', '#8a6f4d'],
  ['Blues', '#3b5a85'],
  ['Latina', '#c2563a'],
];

async function asegurarGenerosAdicionales() {
  for (const [nombre, color] of GENEROS_ADICIONALES) {
    if (await db.prepare('SELECT 1 x FROM generos WHERE nombre = ?').get(nombre)) continue;
    const genero = await db.prepare('INSERT INTO generos(nombre, color) VALUES(?,?)').run(nombre, color);
    await db.prepare('INSERT INTO albumes(id_genero, titulo) VALUES(?,?)').run(genero.lastInsertRowid, nombre + ' Vol. 1');
  }
}

module.exports = { cargarDatosIniciales, asegurarGenerosAdicionales, GENEROS_ADICIONALES };
