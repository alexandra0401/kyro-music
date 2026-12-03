const creditoJamendo = (c) =>
  c.fuente === 'jamendo' && c.enlaceExterno
    ? ` · <a href="${esc(c.enlaceExterno)}" target="_blank" rel="noopener noreferrer" style="color:var(--gold)">Jamendo</a>`
    : '';

const filaCancion = (c, posicion) => `
  <div class="row">
    ${posicion != null ? `<span class="r r-${posicion < 3 ? posicion + 1 : 'n'}">${posicion + 1}</span>` : ''}
    ${portada(c.color, c.album[0])}
    <div class="t"><b>${esc(c.titulo)}</b><br><small>${esc(c.artista)} · ${c.plays} reproducciones${creditoJamendo(c)}</small></div>
    <button onclick="elegirCancion(${c.id})" aria-label="Reproducir ${esc(c.titulo)} por 1 moneda">▶ 1${MONEDA}</button>
  </div>`;

function vistaRocola() {
  $('#v').innerHTML = `
    <div class="cols">
      <section class="cab" id="cab" aria-label="Rocola"></section>
      <div class="lateral">
        <div class="panel">
          <label for="q" style="margin:0 0 .4rem">Buscar canción, artista o álbum</label>
          <input id="q" type="search" value="${esc(busqueda)}" oninput="alEscribir(this.value)" placeholder="Ej: Blinding">
          <div class="chips" role="group" aria-label="Géneros">
            <button class="chip ${generoSel ? '' : 'on'}" data-g="" onclick="elegirGenero(null)">🔥 En furor</button>
            ${catalogo.generos
              .map((g) => `<button class="chip ${generoSel === g.id ? 'on' : ''}" data-g="${g.id}" style="--c:${esc(g.color)}" onclick="elegirGenero(${g.id})">${esc(g.nombre)}</button>`)
              .join('')}
          </div>
        </div>
        <div class="panel lista-panel">
          <h3 id="lt">EN FUROR</h3>
          <div id="ls" class="lista"></div>
        </div>
      </div>
    </div>`;
  dibujarCabina();
  listarCanciones();
}

/** Resalta la etiqueta del género elegido (ninguna si se está buscando por texto). */
function marcarChips() {
  const activa = busqueda.trim() ? 'ninguna' : generoSel == null ? '' : String(generoSel);
  document.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c.dataset.g === activa));
}

/** Elige un género de las etiquetas de arriba (null = volver al ranking "En furor"). */
function elegirGenero(id) {
  generoSel = id;
  busqueda = '';
  const q = $('#q');
  if (q) q.value = '';
  marcarChips();
  listarCanciones();
}

// ---------- La cabina ----------

/** Volumen guardado (0 a 1). */
let volumen = 0.8;
try {
  const guardado = parseFloat(localStorage.getItem('kyro_vol'));
  if (guardado >= 0 && guardado <= 1) volumen = guardado;
} catch (e) {}
audio.volume = volumen;

/**
 * El brazo del tocadiscos: una base con contrapeso, un tubo y la cápsula con la aguja.
 * Gira alrededor de su base (CSS, variable --a). Ver ".arm" en estilos.css.
 */
const BRAZO_SVG = `
  <svg viewBox="0 0 40 194" width="40" height="194" aria-hidden="true">
    <rect x="14" y="2" width="12" height="18" rx="3" fill="#9d8e78"/>
    <line x1="20" y1="14" x2="20" y2="168" stroke="#cfc3ad" stroke-width="5" stroke-linecap="round"/>
    <circle cx="20" cy="34" r="17" fill="#2a1a18" stroke="#7c3638" stroke-width="3"/>
    <circle cx="20" cy="34" r="7" fill="#cfc3ad"/>
    <circle cx="20" cy="34" r="2.5" fill="#2a1a18"/>
    <polygon points="14,164 26,164 25,183 20,191 15,183" fill="#2a1a18" stroke="#e8a33a" stroke-width="2" stroke-linejoin="round"/>
  </svg>`;

/** Dibuja la estructura fija de la cabina UNA sola vez (así el brazo y el disco se mueven suave, sin "saltos"). */
function construirCabina(cabina) {
  cabina.innerHTML = `
    <h2 class="neon">ROCOLA VIRTUAL</h2>
    <div class="stage" id="stage">
      <div class="sleeve"></div>
      <div class="plat"><div class="mover"><div class="vinyl" id="vinilo"><i>KYRO</i></div></div></div>
      <div class="arm" id="brazo">${BRAZO_SVG}</div>
    </div>
    <div class="np" aria-live="polite">
      <small id="cab-estado"></small>
      <b id="cab-titulo"></b>
      <span class="mut" id="cab-artista"></span>
      <small class="mut" id="cab-credito"></small>
      <div class="pg" role="progressbar" aria-label="Avance de la canción"><i id="pgi"></i></div>
    </div>
    <div class="consola">
      <div class="eq" id="eq" aria-hidden="true">${'<i></i>'.repeat(9)}</div>
      <div class="ctrl" id="cab-ctrl"></div>
      <div class="vol">
        <span aria-hidden="true">🔈</span>
        <input type="range" id="vol" min="0" max="100" value="${Math.round(volumen * 100)}" aria-label="Volumen"
               oninput="cambiarVolumen(this.value)">
        <span aria-hidden="true">🔊</span>
      </div>
      <div class="ranura">
        <div class="ranura-moneda" aria-hidden="true"><i></i></div>
        <span>1 moneda = 1 canción</span>
      </div>
    </div>`;
}

/** Pone en la cabina lo que corresponde al estado actual (sin volver a crearla). */
function dibujarCabina() {
  const cabina = $('#cab');
  if (!cabina) return;
  if (!cabina.querySelector('#stage')) construirCabina(cabina);

  const cancion = sonando && sonando.cancion;
  const animando = Boolean(sonando && sonando.animando);
  const girando = Boolean(sonando && sonando.reproduciendo);

  // Escenario: el brazo baja al disco mientras se coloca o suena; se levanta si está pausada o terminó.
  const escenario = $('#stage');
  escenario.classList.toggle('anim', animando);
  escenario.classList.toggle('play', girando);
  $('#vinilo').classList.toggle('spin', girando);
  $('#eq').classList.toggle('on', girando);

  $('#cab-estado').textContent = animando
    ? 'COLOCANDO EL VINILO…'
    : cancion
      ? sonando.reproduciendo ? 'AHORA SUENA' : 'DETENIDA'
      : 'ELIGE UNA CANCIÓN';
  $('#cab-titulo').textContent = cancion ? cancion.titulo : '—';
  $('#cab-artista').textContent = cancion ? cancion.artista : '';
  $('#cab-credito').innerHTML =
    cancion && cancion.fuente === 'jamendo' && cancion.enlaceExterno
      ? `Música de <a href="${esc(cancion.enlaceExterno)}" target="_blank" rel="noopener noreferrer" style="color:var(--gold)">Jamendo</a>`
      : '';

  // Botones de control.
  let botones = '';
  if (animando) {
    botones = '<button class="g" onclick="omitirAnimacion()">Omitir animación</button>';
  } else if (cancion && (sonando.reproduciendo || sonando.pausada)) {
    // Pausar nunca cobra: "Reanudar" sigue ahí hasta que la canción termine o elijas otra.
    botones = `<button onclick="pausarReanudar()">${sonando.pausada ? '▶ Reanudar' : '⏸ Pausar'}</button>`;
  }
  $('#cab-ctrl').innerHTML = botones;

  if (!cancion || animando) {
    $('#pgi').style.width = '0';
    escenario.style.setProperty('--prog', 0);
  }
}

/** Volumen del reproductor. */
function cambiarVolumen(valor) {
  volumen = valor / 100;
  audio.volume = volumen;
  try {
    localStorage.setItem('kyro_vol', String(volumen));
  } catch (e) {}
}

/**
 * Llena la lista de la derecha según el contexto:
 *   - si hay texto en el buscador  → resultados de la búsqueda
 *   - si se eligió un género       → canciones de ese género
 *   - si no                        → ranking "EN FUROR"
 */
async function listarCanciones() {
  const titulo = $('#lt');
  const lista = $('#ls');
  if (!lista) return;

  try {
    if (busqueda.trim()) {
      titulo.textContent = 'RESULTADOS';
      const resultados = await api('/buscar?q=' + encodeURIComponent(busqueda.trim()));
      lista.innerHTML = resultados.length
        ? resultados.map((c) => filaCancion(c)).join('')
        : '<p class="mut">No encontramos resultados para tu búsqueda.</p>';
    } else if (generoSel) {
      const genero = catalogo.generos.find((g) => g.id === generoSel);
      titulo.textContent = genero.nombre.toUpperCase();
      const delGenero = catalogo.canciones.filter((c) => c.idGenero === generoSel);
      lista.innerHTML = delGenero.length
        ? delGenero.map((c) => filaCancion(c)).join('')
        : '<p class="mut">Aún no hay contenido en este género.</p>';
    } else {
      titulo.textContent = 'EN FUROR';
      const ranking = await api('/furor');
      lista.innerHTML = ranking.map((c, i) => filaCancion(c, i)).join('');
    }
  } catch (e) {
    /* si falla la carga, la lista queda como estaba */
  }
}

/** Se ejecuta al escribir en el buscador; espera 200 ms sin teclear para no consultar en cada letra. */
const alEscribir = (texto) => {
  busqueda = texto;
  marcarChips();
  clearTimeout(temporizadorBusqueda);
  temporizadorBusqueda = setTimeout(listarCanciones, 200);
};

// ---------- Pagar y reproducir ----------

/** Paso 1: el usuario pulsa ▶. Se le pide confirmar el cobro (o se le dice que no tiene monedas). */
function elegirCancion(id) {
  const cancion = catalogo.canciones.find((c) => c.id === id);

  if (usuario.saldo < 1) {
    return abrirModal(`
      <h2>Sin monedas</h2>
      <p>Tu saldo es 0. Gana monedas jugando o recarga con dinero real.</p>
      <div class="acts">
        <button onclick="cerrarModal();irA('arena')">Ir a la Arena</button>
        <button class="p" onclick="cerrarModal();irA('recarga')">Recargar</button>
        <button class="g" onclick="cerrarModal()">Cerrar</button>
      </div>`);
  }

  // Esta clave identifica ESTE intento de cobro: si se envía dos veces, el servidor cobra una sola.
  const clave = generarId();
  abrirModal(`
    <h2>Confirmar cobro</h2>
    <p>Reproducir <b>${esc(cancion.titulo)}</b> cuesta 1 moneda. Tu saldo: ${usuario.saldo}.</p>
    <div class="acts">
      <button onclick="this.disabled=true;cobrarYReproducir(${id},'${clave}')">Confirmar</button>
      <button class="g" onclick="cerrarModal()">Cancelar</button>
    </div>`);
}

/** Paso 2: el usuario confirmó. Se cobra en el servidor y empieza la animación del vinilo. */
async function cobrarYReproducir(id, clave) {
  cerrarModal();

  // Truco: se "inicia" un audio vacío ahora mismo, mientras dura el clic del usuario.
  // Los navegadores solo permiten reproducir sonido después de una acción del usuario;
  // así el audio real podrá sonar luego, cuando termine la animación.
  audio.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
  audio.play().catch(() => {});

  try {
    const r = await api('/reproducir', { cancionId: id, clave });
    actualizarSaldo(r.saldo);
    mostrarAviso('Cobro confirmado: −1 moneda');

    audio.pause();
    clearTimeout(temporizadorVinilo);
    sonando = {
      cancion: catalogo.canciones.find((c) => c.id === id),
      animando: true,
      reproduciendo: false,
      pausada: false,
      url: r.streamUrl, // enlace firmado para pedir el audio
    };

    // Si el usuario estaba en otra pestaña, se le lleva a la Rocola.
    if (vista !== 'rocola') {
      vista = 'rocola';
      dibujarEstructura();
    } else {
      dibujarCabina();
    }

    // Tras la animación (2,4 s; casi nada si el usuario prefiere menos movimiento) empieza el sonido.
    const reducirMovimiento = matchMedia('(prefers-reduced-motion:reduce)').matches;
    temporizadorVinilo = setTimeout(omitirAnimacion, reducirMovimiento ? 50 : 2600);
  } catch (e) {
    if (e.status === 402) {
      // El servidor dice que no hay saldo: se corrige lo que se ve y se vuelve a preguntar.
      usuario.saldo = 0;
      actualizarSaldo(0);
      elegirCancion(id);
    } else {
      mostrarAviso(e.message);
    }
  }
}

/** Termina la animación (sola o por el botón "Omitir") y empieza a sonar la canción. */
function omitirAnimacion() {
  clearTimeout(temporizadorVinilo);
  if (!sonando || !sonando.animando) return;

  sonando.animando = false;
  audio.src = sonando.url;
  audio
    .play()
    .then(() => {
      sonando.reproduciendo = true;
      dibujarCabina();
    })
    .catch(() => {
      // El navegador no dejó sonar solo: queda en pausa y el usuario pulsa "Reanudar".
      sonando.pausada = true;
      dibujarCabina();
    });

  // Barra de progreso mientras suena.
  audio.ontimeupdate = () => {
    const barra = $('#pgi');
    if (barra && audio.duration) {
      const avance = audio.currentTime / audio.duration;
      barra.style.width = avance * 100 + '%';
      $('#stage').style.setProperty('--prog', avance); // el brazo avanza poco a poco hacia el centro del disco
    }
  };
  audio.onended = () => {
    sonando.reproduciendo = false;
    sonando.pausada = false;
    dibujarCabina();
  };
  dibujarCabina();
}

/** Botón Pausar / Reanudar. */
function pausarReanudar() {
  if (!sonando) return;

  if (audio.paused) {
    audio.play().catch(() => {
      // Si el enlace de audio venció (pausa muy larga) o no hay conexión, la canción queda en pausa.
      sonando.pausada = true;
      sonando.reproduciendo = false;
      dibujarCabina();
      mostrarAviso('No se pudo reanudar. Revisa tu conexión e inténtalo de nuevo.');
    });
    sonando.pausada = false;
    sonando.reproduciendo = true;
  } else {
    audio.pause();
    sonando.pausada = true;
    sonando.reproduciendo = false;
  }
  dibujarCabina(); // al pausar, el brazo se levanta; al reanudar, vuelve a bajar
}
