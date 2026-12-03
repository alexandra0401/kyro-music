
const fechaLarga = (fechaBD) =>
  fechaBD
    ? new Date(fechaBD.replace(' ', 'T') + 'Z').toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })
    : '—';

const dato = (valor, texto) => `<div class="stat"><b>${valor}</b><span>${texto}</span></div>`;

async function vistaPerfil() {
  let est = { miembroDesde: null, canciones: 0, partidasGanadas: 0, monedasGanadas: 0 };
  try {
    est = await api('/perfil');
  } catch (e) {}

  const rol = ETIQUETAS_ROL[usuario.rol] || usuario.rol;
  const equipo = usuario.rol === 'admin' ? await htmlEquipo() : '';

  $('#v').innerHTML = `
    <div class="perfil">
      <section class="panel perfil-cabecera">
        ${avatar(usuario.nombre, true)}
        <div>
          <h2 class="perfil-titulo">${esc(usuario.nombre)}</h2>
          <span class="insignia">${esc(rol)}</span>
          <p class="mut perfil-sub">${esc(usuario.correo)}</p>
          <p class="mut perfil-sub">Miembro desde ${fechaLarga(est.miembroDesde)}</p>
        </div>
      </section>

      <section class="stats" aria-label="Mi actividad">
        ${dato(MONEDA + ' ' + usuario.saldo, 'Monedas')}
        ${dato(est.canciones, 'Canciones escuchadas')}
        ${dato(est.partidasGanadas, 'Partidas ganadas')}
        ${dato(est.monedasGanadas, 'Monedas conseguidas')}
      </section>

      ${!usuario.celular ? '<p class="ok">Falta un dato: escribe tu celular para terminar de configurar tu cuenta.</p>' : ''}

      ${equipo}

      <section class="panel">
        <h3>MI ROL</h3>
        ${selectorRol('pr', usuario.rol)}
        <p id="pr-err" class="bad" role="alert"></p>
        <div class="acts"><button onclick="cambiarMiRol()">Cambiar rol</button></div>
      </section>

      <section class="panel">
        <h3>MIS DATOS</h3>
        <label for="pn">Nombre</label>
        <input id="pn" value="${esc(usuario.nombre)}" autocomplete="name">
        <label for="pc">Celular</label>
        <input id="pc" type="tel" inputmode="numeric" value="${esc(usuario.celular || '')}" placeholder="3001234567" autocomplete="tel">
        <label for="pa">Número de cuenta (Nequi o bancaria)</label>
        <input id="pa" inputmode="numeric" autocomplete="off" placeholder="${usuario.cuenta ? esc(usuario.cuenta) + ' — escribe uno nuevo para cambiarlo' : 'Solo números (opcional)'}">
        <p id="pe" class="bad" role="alert"></p>
        <div class="acts">
          <button onclick="guardarPerfil()">Guardar cambios</button>
          ${PANEL_POR_ROL[usuario.rol] ? `<button class="g" onclick="irA('panel')">Ir a ${esc(PANEL_POR_ROL[usuario.rol])}</button>` : ''}
          <button class="g" onclick="cerrarSesion()">Cerrar sesión</button>
        </div>
      </section>
    </div>`;
}

async function cambiarMiRol() {
  try {
    const r = await api('/rol', { rol: $('#pr').value, codigo: $('#pr-clave') ? $('#pr-clave').value : undefined });
    usuario = r.usuario;
    guardarPase(r.pase); 
    mostrarAviso('Ahora tu rol es: ' + ETIQUETAS_ROL[usuario.rol] + '.');
    dibujarEstructura();
  } catch (e) {
    $('#pr-err').textContent = e.message;
  }
}

async function guardarPerfil() {
  try {
    const cuerpo = { nombre: $('#pn').value, celular: $('#pc').value };
    if ($('#pa').value.trim()) cuerpo.cuenta = $('#pa').value;
    usuario = (await api('/perfil', cuerpo, 'PUT')).usuario;
    mostrarAviso('Perfil guardado.');
    dibujarEstructura(); 
  } catch (e) {
    $('#pe').textContent = e.message;
  }
}


async function htmlEquipo() {
  if (!paseAdmin) {
    return `
      <section class="panel">
        <h3>MI EQUIPO · SOPORTE Y FINANZAS</h3>
        <p class="mut">Escribe tu código de administrador para manejar al equipo desde aquí.</p>
        <div class="acts"><button onclick="irA('panel')">🔒 Escribir código</button></div>
      </section>`;
  }
  let gente;
  try {
    gente = await api('/admin/usuarios');
  } catch (e) {
    return '';
  }

  const fila = (u) => `
    <div class="row panel-fila">
      <div class="t"><b>${esc(u.nombre)}</b>${u.activo ? '' : ' <span class="fila-mal">(suspendido)</span>'}<br><small>${esc(u.correo)} · 📱 ${esc(u.celular || 'sin celular')}</small></div>
      <button class="g" onclick="equipoSuspender(${u.id}, ${u.activo ? 0 : 1})">${u.activo ? 'Suspender' : 'Activar'}</button>
      <button class="g" onclick="equipoCambiarRol(${u.id}, 'oyente')">Quitar del equipo</button>
    </div>`;
  const grupo = (rolGrupo, titulo, vacio) => {
    const miembros = gente.filter((u) => u.rol === rolGrupo);
    return `<h4 class="equipo-titulo">${titulo} (${miembros.length})</h4>${miembros.length ? miembros.map(fila).join('') : `<p class="mut">${vacio}</p>`}`;
  };
  const candidatos = gente.filter((u) => ['oyente', 'artista'].includes(u.rol) && u.activo);

  return `
    <section class="panel">
      <h3>MI EQUIPO · SOPORTE Y FINANZAS</h3>
      <div class="acts" style="margin-top:0">
        <button class="g" onclick="subPanel='soporte';irA('panel')">🎧 Abrir Soporte</button>
        <button class="g" onclick="subPanel='finanzas';irA('panel')">💳 Abrir Finanzas</button>
      </div>
      ${grupo('soporte', '🎧 Soporte', 'Todavía nadie tiene el rol de soporte.')}
      ${grupo('finanzas', '💳 Finanzas', 'Todavía nadie tiene el rol de finanzas.')}
      <h4 class="equipo-titulo">Sumar a una persona</h4>
      ${
        candidatos.length
          ? `<label for="eq-u">Persona</label>
             <select id="eq-u">${candidatos.map((u) => `<option value="${u.id}">${esc(u.nombre)} · ${esc(u.correo)}</option>`).join('')}</select>
             <label for="eq-r">Pasarla a</label>
             <select id="eq-r"><option value="soporte">Soporte</option><option value="finanzas">Finanzas</option></select>
             <div class="acts"><button onclick="equipoCambiarRol(+$('#eq-u').value, $('#eq-r').value)">Agregar al equipo</button></div>`
          : '<p class="mut">No hay oyentes ni artistas para sumar. Quien se registre aparecerá aquí.</p>'
      }
    </section>`;
}

async function equipoCambiarRol(id, rolNuevo) {
  try {
    await api(`/admin/usuarios/${id}/rol`, { rol: rolNuevo }, 'PUT');
    mostrarAviso(rolNuevo === 'oyente' ? 'Quitado del equipo.' : 'Agregado al equipo de ' + ETIQUETAS_ROL[rolNuevo] + '.');
  } catch (e) {
    mostrarAviso(e.message);
  }
  vistaPerfil();
}

async function equipoSuspender(id, activo) {
  try {
    await api('/admin/usuarios/' + id, { activo: !!activo }, 'PATCH');
  } catch (e) {
    mostrarAviso(e.message);
  }
  vistaPerfil();
}
