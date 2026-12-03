
const AJUSTES_EDITABLES = [
  ['tope_diario', 'Tope diario de monedas por juego'],
  ['premio_facil', 'Premio fácil'],
  ['premio_medio', 'Premio medio'],
  ['premio_dificil', 'Premio difícil'],
  ['costo_cancion', 'Costo por canción'],
  ['bono_diario', 'Moneda diaria'],
];

const PESTANAS_GESTION = [
  ['soporte', '🎧 Soporte', ['admin', 'soporte']],
  ['finanzas', '💳 Finanzas', ['admin', 'finanzas']],
  ['ajustes', '⚙️ Ajustes', ['admin']],
  ['catalogo', '🎵 Catálogo', ['admin']],
  ['roles', '👥 Roles', ['admin']],
  ['actividad', '📜 Actividad', ['admin']],
];

const envolver = (...bloques) => bloques.filter(Boolean).map((h) => `<div class="panel" style="margin-bottom:1rem">${h}</div>`).join('');

async function vistaPanel() {
  if (usuario.rol === 'artista') return vistaArtista();
  if (usuario.rol === 'admin' && !paseAdmin) return vistaCodigoAdmin(); 
  

  const pestanas = PESTANAS_GESTION.filter((p) => p[2].includes(usuario.rol));
  if (!pestanas.some((p) => p[0] === subPanel)) subPanel = pestanas[0][0];

  let contenido;
  try {
    contenido = await contenidoGestion(subPanel);
  } catch (e) {
    if (e.data && e.data.codigoAdmin) return vistaCodigoAdmin(); 
    throw e;
  }

  $('#v').innerHTML = `
    <div class="subpestanas" role="tablist" aria-label="Gestión">
      ${pestanas.map(([id, texto]) => `<button role="tab" aria-selected="${id === subPanel}" class="${id === subPanel ? 'on' : ''}" onclick="irASubPanel('${id}')">${texto}</button>`).join('')}
    </div>
    ${contenido}`;
}

function irASubPanel(id) {
  subPanel = id;
  vistaPanel();
}

async function contenidoGestion(id) {
  if (id === 'soporte') {
    return `<div class="panel">${htmlUsuarios(await api('/admin/usuarios'), 'soporte')}</div>`;
  }
  if (id === 'finanzas') {
    const [economia, pagos, usuarios] = await Promise.all([api('/admin/economia'), api('/admin/pagos'), api('/admin/usuarios')]);
    return `<div class="cols"><div>${envolver(htmlEconomia(economia), htmlPagos(pagos))}</div><div>${envolver(htmlUsuarios(usuarios, 'finanzas'))}</div></div>`;
  }
  if (id === 'ajustes') return `<div class="panel">${htmlAjustes(await api('/admin/config'))}</div>`;
  if (id === 'catalogo') return `<div class="cols"><div>${envolver(htmlCatalogo())}</div><div>${envolver(htmlJamendo())}</div></div>`;
  if (id === 'roles') return `<div class="panel">${htmlUsuarios(await api('/admin/usuarios'), 'roles')}</div>`;
  return `<div class="panel">${htmlAuditoria(await api('/admin/auditoria'))}</div>`; 
}

function vistaCodigoAdmin() {
  $('#v').innerHTML = `
    <div class="panel candado">
      <div class="candado-icono" aria-hidden="true">🔒</div>
      <h3>ACCESO DE ADMINISTRADOR</h3>
      <p class="mut">Escribe el código de administrador para entrar al panel de gestión.</p>
      <label for="ca">Código</label>
      ${campoClave('ca', 'off')}
      <p id="ca-err" class="bad" role="alert"></p>
      <div class="acts" style="justify-content:center"><button onclick="desbloquearAdmin()">Entrar al panel</button></div>
    </div>`;
  $('#ca').onkeydown = (e) => {
    if (e.key === 'Enter') desbloquearAdmin(); 
  };
  $('#ca').focus();
}

async function desbloquearAdmin() {
  try {
    guardarPase((await api('/admin/desbloquear', { codigo: $('#ca').value })).pase);
    vistaPanel();
  } catch (e) {
    $('#ca-err').textContent = e.message;
    $('#ca').select();
  }
}


const htmlEconomia = (e) => `
  <h3>ECONOMÍA</h3>
  <p>Emitidas: ${e.emitidas} · Gastadas: ${e.gastadas} · Compradas: ${e.compradas} · Ingresos: ${dinero(e.ingresosCop)}</p>`;

const htmlAjustes = (ajustes) => `
  <h3>AJUSTES</h3>
  ${AJUSTES_EDITABLES.map(
    ([clave, texto]) => `
    <label for="c_${clave}">${texto}</label>
    <input id="c_${clave}" type="number" min="0" value="${ajustes[clave]}">`
  ).join('')}
  <div class="acts"><button onclick="guardarAjustes()">Guardar</button></div>`;

const htmlPagos = (pagos) => `
  <h3>ÚLTIMOS PAGOS</h3>
  ${
    pagos.length
      ? pagos
          .map(
            (p) => `
    <div class="row">
      <div class="t"><b>${dinero(p.monto)}</b> · <span class="${p.estado === 'APROBADO' ? 'fila-ok' : p.estado === 'PENDIENTE' ? 'mut' : 'fila-mal'}">${p.estado}</span><br>
      <small>${esc(p.nombre)} (${esc(p.correo)}) · ${esc(p.metodo || '—')} · ${esc(fechaHora(p.fecha))} · ${esc(p.referencia)}</small></div>
    </div>`
          )
          .join('')
      : '<p class="mut">Todavía no hay pagos.</p>'
  }`;

const htmlCatalogo = () => `
  <h3>CATÁLOGO</h3>
  <label for="gn">Nuevo género</label>
  <input id="gn">
  <div class="acts"><button onclick="crearGenero()">Crear género</button></div>

  <label for="st">Título</label><input id="st">
  <label for="sa">Artista</label><input id="sa">
  <label for="sl">Álbum</label>
  <select id="sl">${catalogo.albumes.map((a) => `<option value="${a.id}">${esc(a.titulo)}</option>`).join('')}</select>
  <label for="sd">Duración (s)</label>
  <input id="sd" type="number" value="200">
  <div class="acts"><button onclick="cargarCancion()">Cargar canción</button></div>`;

function htmlUsuarios(usuarios, modo) {
  const titulos = { soporte: 'USUARIOS', finanzas: 'CUENTAS PARA PAGOS', roles: 'ROLES DE LOS USUARIOS' };
  const lista = modo === 'finanzas' ? usuarios.filter((u) => u.cuenta) : usuarios;

  return `
    <h3>${titulos[modo]} (${lista.length})</h3>
    ${
      lista.length
        ? lista
            .map((u) => {
              const esYo = u.id === usuario.id;
              const suspendible = modo === 'soporte' && u.rol !== 'admin' && (usuario.rol === 'admin' || ['oyente', 'artista'].includes(u.rol));
              return `
      <div class="row panel-fila">
        <div class="t"><b>${esc(u.nombre)}</b>${u.activo ? '' : ' <span class="fila-mal">(suspendido)</span>'}<br>
          <small>${esc(u.correo)} · 📱 ${esc(u.celular || 'sin celular')}${u.cuenta ? ' · cuenta ' + esc(u.cuenta) : ''} · ${u.saldo} monedas${u.conGoogle ? ' · Google' : ''}</small>
        </div>
        ${
          modo === 'roles' && !esYo
            ? `<select class="rol" aria-label="Rol de ${esc(u.nombre)}" onchange="cambiarRol(${u.id}, this.value)">
                 ${Object.keys(ETIQUETAS_ROL).map((r) => `<option value="${r}" ${r === u.rol ? 'selected' : ''}>${ETIQUETAS_ROL[r]}</option>`).join('')}
               </select>`
            : `<small class="mut">${ETIQUETAS_ROL[u.rol]}${esYo ? ' (tú)' : ''}</small>`
        }
        ${modo === 'finanzas' ? `<button class="g" onclick="verCuenta(${u.id})">Ver cuenta</button>` : ''}
        ${suspendible ? `<button class="g" onclick="cambiarEstadoUsuario(${u.id},${u.activo ? 0 : 1})">${u.activo ? 'Suspender' : 'Activar'}</button>` : ''}
      </div>`;
            })
            .join('')
        : '<p class="mut">No hay usuarios con número de cuenta registrado.</p>'
    }`;
}

const htmlAuditoria = (registros) => `
  <h3>REGISTRO DE ACTIVIDAD</h3>
  ${
    registros.length
      ? registros.map((r) => `<div class="row"><div class="t"><b>${esc(r.accion)}</b> · ${esc(r.detalle || '')}<br><small>${esc(r.quien)} · ${esc(fechaHora(r.fecha))}</small></div></div>`).join('')
      : '<p class="mut">Sin actividad todavía.</p>'
  }`;

async function guardarAjustes() {
  const cuerpo = {};
  AJUSTES_EDITABLES.forEach(([clave]) => (cuerpo[clave] = parseInt($('#c_' + clave).value, 10) || 0));
  try {
    await api('/admin/config', cuerpo, 'PUT');
    mostrarAviso('Configuración guardada, ya está activa.');
    vistaPanel();
  } catch (e) {
    mostrarAviso(e.message);
  }
}

async function crearGenero() {
  try {
    await api('/admin/generos', { nombre: $('#gn').value });
    catalogo = await api('/catalogo'); 
    mostrarAviso('Género creado.');
    vistaPanel();
  } catch (e) {
    mostrarAviso(e.message);
  }
}

async function cargarCancion() {
  try {
    await api('/admin/canciones', {
      titulo: $('#st').value,
      artista: $('#sa').value,
      albumId: $('#sl').value,
      duracion: $('#sd').value,
    });
    catalogo = await api('/catalogo');
    mostrarAviso('Canción cargada.');
    vistaPanel();
  } catch (e) {
    mostrarAviso(e.message);
  }
}

async function cambiarEstadoUsuario(id, activo) {
  try {
    await api('/admin/usuarios/' + id, { activo: !!activo }, 'PATCH');
  } catch (e) {
    mostrarAviso(e.message);
  }
  vistaPanel();
}

async function cambiarRol(id, rol) {
  try {
    await api(`/admin/usuarios/${id}/rol`, { rol }, 'PUT');
    mostrarAviso('Rol actualizado.');
  } catch (e) {
    mostrarAviso(e.message);
  }
  vistaPanel();
}

async function verCuenta(id) {
  try {
    const r = await api(`/admin/usuarios/${id}/cuenta`);
    abrirModal(`
      <h2>Cuenta de ${esc(r.nombre)}</h2>
      <p class="neon" style="font-size:1.4rem">${esc(r.cuenta)}</p>
      <p class="mut">Esta consulta quedó registrada. Úsala solo para pagos a esta persona.</p>
      <div class="acts"><button onclick="cerrarModal()">Cerrar</button></div>`);
  } catch (e) {
    mostrarAviso(e.message);
  }
}

async function vistaArtista() {
  const canciones = await api('/artista/canciones');
  const reproducciones = canciones.reduce((suma, c) => suma + c.plays, 0);

  $('#v').innerHTML = `
    <div class="cols">
      <div class="panel">
        <h3>SUBIR UNA CANCIÓN</h3>
        <label for="at">Título</label><input id="at">
        <label for="aa">Álbum</label>
        <select id="aa">${catalogo.albumes.map((a) => `<option value="${a.id}">${esc(a.titulo)} · ${esc(a.genero)}</option>`).join('')}</select>
        <label for="ad">Duración (segundos)</label>
        <input id="ad" type="number" min="10" max="3600" value="200">
        <label style="display:flex;gap:.5rem;align-items:flex-start;color:var(--cream)">
          <input id="ar" type="checkbox" style="width:auto;margin-top:.25rem">
          <span>Confirmo que soy titular de los derechos de esta canción o tengo autorización para publicarla.</span>
        </label>
        <div class="acts"><button onclick="crearCancionArtista()">Crear canción</button></div>
        <p class="mut" style="font-size:.85rem">Después de crearla, sube su archivo MP3 (máximo 15 MB). Mientras no tenga archivo, suena un audio de demostración.</p>
      </div>
      <div class="panel">
        <h3>MIS CANCIONES · ${reproducciones} reproducciones</h3>
        ${
          canciones.length
            ? canciones
                .map(
                  (c) => `
          <div class="row panel-fila">
            <div class="t"><b>${esc(c.titulo)}</b><br><small>${esc(c.album)} · ${c.plays} reproducciones · ${c.tieneAudio ? '<span class="fila-ok">MP3 subido</span>' : '<span class="mut">sin MP3 (demo)</span>'}</small></div>
            <label class="g" style="margin:0;cursor:pointer;border:1px solid var(--maroon2);border-radius:8px;padding:.45rem .8rem;color:var(--cream)">
              ${c.tieneAudio ? 'Reemplazar MP3' : 'Subir MP3'}
              <input type="file" accept=".mp3,audio/mpeg" hidden onchange="subirAudio(${c.id}, this)">
            </label>
          </div>`
                )
                .join('')
            : '<p class="mut">Aún no tienes canciones. Crea la primera.</p>'
        }
      </div>
    </div>`;
}

async function crearCancionArtista() {
  try {
    await api('/artista/canciones', {
      titulo: $('#at').value,
      albumId: $('#aa').value,
      duracion: $('#ad').value,
      derechos: $('#ar').checked,
    });
    catalogo = await api('/catalogo');
    mostrarAviso('Canción creada. Ahora sube su MP3.');
    vistaArtista();
  } catch (e) {
    mostrarAviso(e.message);
  }
}

async function subirAudio(id, entrada) {
  const archivo = entrada.files[0];
  if (!archivo) return;
  if (archivo.size > 15 * 1024 * 1024) return mostrarAviso('El archivo supera los 15 MB.');
  mostrarAviso('Subiendo…');
  try {
    const respuesta = await fetch(`/api/artista/canciones/${id}/audio`, {
      method: 'PUT',
      headers: { 'content-type': 'audio/mpeg', authorization: 'Bearer ' + token },
      body: archivo,
    });
    const datos = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) throw new Error(datos.error || 'No se pudo subir el archivo.');
    mostrarAviso('MP3 subido.');
  } catch (e) {
    mostrarAviso(e.message);
  }
  vistaArtista();
}
