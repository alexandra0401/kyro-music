
const PESTANAS = [
  ['rocola', 'Rocola'],
  ['arena', 'Arena de Juegos'],
  ['recarga', 'Recargar'],
  ['hist', 'Historial'],
];

const DIBUJAR_VISTA = {
  rocola: () => vistaRocola(),
  arena: () => vistaArena(),
  recarga: () => vistaRecarga(),
  hist: () => vistaHistorial(),
  perfil: () => vistaPerfil(),
  panel: () => vistaPanel(),
};

function dibujarEstructura() {
  const pestanas = [...PESTANAS];
  if (PANEL_POR_ROL[usuario.rol]) pestanas.push(['panel', PANEL_POR_ROL[usuario.rol]]); 

  $('#app').innerHTML = `
    <header>
      <span class="logo">KYRO MUSIC</span>
      <span class="coins" id="coins" aria-label="Saldo">${usuario.saldo} MONEDAS</span>
      <div class="usuario-menu">
        <button class="perfil-chip ${vista === 'perfil' ? 'on' : ''}" id="btn-menu" onclick="alternarMenu(event)"
                aria-haspopup="true" aria-expanded="false" aria-controls="menu-usuario" aria-label="Menú de ${esc(usuario.nombre)}">
          ${avatar(usuario.nombre)}
          <span class="perfil-nombre">Hola, ${esc(usuario.nombre.split(' ')[0])}</span>
          <span class="hamburguesa" aria-hidden="true"><i></i><i></i><i></i></span>
        </button>
        <div class="menu-desplegable" id="menu-usuario" role="menu" hidden>
          <button role="menuitem" onclick="cerrarMenu();irA('perfil')">👤 Mi perfil</button>
          <button role="menuitem" class="peligro" onclick="cerrarMenu();cerrarSesion()">🚪 Cerrar sesión</button>
        </div>
      </div>
      <nav>${pestanas.map(([id, texto]) => `<button class="${vista === id ? 'on' : ''}" onclick="irA('${id}')">${texto}</button>`).join('')}</nav>
    </header>
    <main id="v"></main>
    <div class="cta">
      <span>¿Sin monedas? Juega y gana, o recarga cuando quieras.</span>
      <button onclick="irA('arena')">Jugar Memory Match</button>
      <button class="g" onclick="irA('recarga')">Recargar con dinero</button>
    </div>`;

  DIBUJAR_VISTA[vista]();
}

const irA = (nuevaVista) => {
  partida = null; 
  vista = nuevaVista;
  dibujarEstructura();
};

const actualizarSaldo = (n) => {
  usuario.saldo = n;
  const etiqueta = $('#coins');
  if (etiqueta) etiqueta.textContent = n + ' MONEDAS';
};

async function refrescarUsuario() {
  usuario = (await api('/yo')).usuario;
  actualizarSaldo(usuario.saldo);
}

function alternarMenu(evento) {
  evento.stopPropagation();
  const menu = $('#menu-usuario');
  const abrir = menu.hidden;
  menu.hidden = !abrir;
  $('#btn-menu').setAttribute('aria-expanded', String(abrir));
  $('#btn-menu').classList.toggle('abierto', abrir);
  if (abrir) menu.querySelector('button').focus();
}

function cerrarMenu() {
  const menu = $('#menu-usuario');
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  $('#btn-menu').setAttribute('aria-expanded', 'false');
  $('#btn-menu').classList.remove('abierto');
}

document.addEventListener('click', cerrarMenu);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#menu-usuario') && !$('#menu-usuario').hidden) {
    cerrarMenu();
    $('#btn-menu').focus();
  }
});
