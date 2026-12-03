
const NIVELES = [
  ['facil', 'Fácil · 4 parejas'],
  ['medio', 'Medio · 6 parejas'],
  ['dificil', 'Difícil · 8 parejas'],
];

async function vistaArena() {
  let estado = { ganadoHoy: 0, tope: 0 };
  try {
    estado = await api('/juego/estado');
  } catch (e) {}

  $('#v').innerHTML = `
    <div class="panel">
      <h3>MINIJUEGO DE MEMORIA</h3>
      <p class="mut">Encuentra las parejas de dibujos iguales para ganar monedas. Hoy ganaste ${estado.ganadoHoy} de ${estado.tope} posibles.</p>
      <div class="acts" style="margin:0">
        ${NIVELES.map(([id, texto]) => `<button onclick="jugar('${id}')">${texto}</button>`).join('')}
        <button class="g" onclick="irA('rocola')">Volver al explorador</button>
      </div>
      <div id="gm"></div>
    </div>`;

  if (partida) dibujarTablero();
}

async function jugar(nivel) {
  try {
    const r = await api('/juego/iniciar', { nivel });
    partida = { id: r.id, total: r.cartas, caras: {}, encontradas: [], abierta: null, bloqueada: false, intentos: 0 };
    dibujarTablero();
  } catch (e) {
    mostrarAviso(e.message);
  }
}

const COLOR_DIBUJO = {
  '🎸': ['#ff5fa2', '#b3256a'], 
  '🎤': ['#a66bff', '#5b2bb8'], 
  '🎧': ['#2ec4b6', '#127a70'], 
  '🎹': ['#ffb02e', '#c26a00'],
  '🥁': ['#ff5d5d', '#a81f2b'], 
  '🎷': ['#4da3ff', '#1a56b0'], 
  '🎺': ['#ffe14d', '#b8920a'],
  '💿': ['#5fd16b', '#217a33'], 
};

const contenidoCara = (clave) => `<span class="dib">${esc(clave)}</span>`;

function estiloCara(clave) {
  const [claro, oscuro] = COLOR_DIBUJO[clave] || ['#c14b7b', '#8f2f58'];
  return `style="background:linear-gradient(145deg,${claro},${oscuro});border-color:${claro}"`;
}

function dibujarTablero() {
  const cartas = Array.from({ length: partida.total }, (_, i) => {
    const cara = partida.caras[i];
    const clases = `mc ${cara ? 'up' : ''} ${partida.encontradas.includes(i) ? 'ok2' : ''}`;
    const contenido = cara ? contenidoCara(cara) : '<div><div class="d"></div>KYRO</div>';
    const etiqueta = cara ? `Carta ${i + 1}: ${cara}` : `Carta ${i + 1}`;
    return `<button class="${clases}" ${cara ? estiloCara(cara) : ''} onclick="voltearCarta(${i})" aria-label="${etiqueta}">${contenido}</button>`;
  });

  $('#gm').innerHTML = `
    <p>Intentos: <b>${partida.intentos}</b></p>
    <div class="cards">${cartas.join('')}</div>`;
}

async function voltearCarta(i) {
  if (!partida || partida.bloqueada || partida.caras[i]) return;
  partida.bloqueada = true; 

  try {
    const r = await api(`/juego/${partida.id}/voltear`, { indice: i });
    partida.caras[i] = r.cara;
    partida.intentos = r.intentos ?? partida.intentos;
    dibujarTablero();

    if (r.coincide === null) {
      partida.abierta = i;
      partida.bloqueada = false;
      return;
    }

    if (r.coincide === false) {
      const primera = partida.abierta;
      setTimeout(() => {
        delete partida.caras[i];
        delete partida.caras[primera];
        partida.abierta = null;
        partida.bloqueada = false;
        dibujarTablero();
      }, 800);
      return;
    }

    partida.encontradas.push(partida.abierta, i);
    partida.abierta = null;
    partida.bloqueada = false;
    dibujarTablero();

    if (r.terminada) mostrarResultado(r);
  } catch (e) {
    partida.bloqueada = false;
    mostrarAviso(e.message);
  }
}

function mostrarResultado(r) {
  actualizarSaldo(r.saldo);

  if (r.premio > 0) {
    abrirModal(`
      <h2>¡Ganaste ${r.premio} monedas!</h2>
      <p>${esc(r.explicacion)}.</p>
      <div class="acts">
        <button onclick="cerrarModal();irA('rocola')">Volver al explorador</button>
        <button class="g" onclick="cerrarModal();irA('arena')">Jugar otra</button>
      </div>`);
    animarMonedas(r.premio);
  } else {
    abrirModal(`
      <h2>Límite diario alcanzado</h2>
      <p>Hoy ya ganaste el máximo de monedas jugando. Vuelve mañana o recarga.</p>
      <div class="acts">
        <button class="p" onclick="cerrarModal();irA('recarga')">Recargar</button>
        <button class="g" onclick="cerrarModal()">Cerrar</button>
      </div>`);
  }
  partida = null;
}
