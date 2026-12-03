async function guardarSesion(respuesta) {
  token = respuesta.token;
  usuario = respuesta.usuario;
  guardarPase(respuesta.pase); 
  try {
    localStorage.setItem('kyro_t', token);
  } catch (e) {
   
  }
  if (respuesta.aviso) mostrarAviso(respuesta.aviso);
  await iniciarApp();
  if (usuario && respuesta.bono > 0) animarMonedas(respuesta.bono); 
}

function cerrarSesion(silencioso) {
  try {
    if (token && !silencioso) api('/auth/logout', {}); 
  } catch (e) {}
  token = usuario = null;
  guardarPase(null);
  try {
    localStorage.removeItem('kyro_t');
  } catch (e) {}
  audio.pause();
  sonando = null;
  try {
    google.accounts.id.disableAutoSelect(); 
  } catch (e) {}
  vistaAuth();
  if (silencioso) mostrarAviso('Tu sesión terminó. Inicia sesión de nuevo.');
}

async function iniciarApp() {
  if (!token) return vistaAuth();
  try {
    const yo = await api('/yo');
    usuario = yo.usuario;
    catalogo = await api('/catalogo');
    vista = 'rocola';
    generoSel = null;
    busqueda = '';
    dibujarEstructura();
    if (!usuario.celular) irA('perfil'); 
  } catch (e) {
    vistaAuth();
  }
}

function vistaAuth(modo = 'in') {
  const esRegistro = modo === 'up';
  $('#app').innerHTML = `
    <div class="auth-pagina">
     <div class="auth ${esRegistro ? 'auth-ancho' : ''}">
      <h1 class="neon auth-titulo">KYRO MUSIC</h1>
      <div class="panel">
        <h3>${esRegistro ? 'CREAR CUENTA' : 'INICIAR SESIÓN'}</h3>
        ${
          esRegistro
            ? `<div id="gbtn" class="gbtn-caja"></div>
               <p class="separador"><span>o con tu correo</span></p>`
            : ''
        }
        ${esRegistro ? '<label for="nm">Nombre</label><input id="nm" autocomplete="name">' : ''}
        <label for="em">${esRegistro ? 'Correo' : 'Correo o celular'}</label>
        <input id="em" ${esRegistro ? 'type="email" autocomplete="email"' : 'autocomplete="username"'} autocapitalize="off" spellcheck="false" placeholder="${esRegistro ? 'nombre@gmail.com' : 'nombre@gmail.com o tu celular'}">
        ${
          esRegistro
            ? `<label for="ce">Celular</label>
               <input id="ce" type="tel" inputmode="numeric" autocomplete="tel" placeholder="3001234567">`
            : ''
        }
        ${esRegistro ? selectorRol('rl', 'oyente') : ''}
        <label for="pw">Contraseña${esRegistro ? ' <span class="mut">(mínimo 8 caracteres)</span>' : ''}</label>
        ${campoClave('pw', (esRegistro ? 'new' : 'current') + '-password')}
        <p id="err" class="bad" role="alert"></p>
        ${
          esRegistro
            ? '<p class="mut" style="font-size:.85rem">Al registrarte aceptas la <a href="#" onclick="mostrarPrivacidad();return false" style="color:var(--gold)">política de privacidad</a>.</p>'
            : ''
        }
        <div class="acts">
          <button onclick="${esRegistro ? 'registrar()' : 'entrar()'}">${esRegistro ? 'Registrarme y recibir 20 monedas' : 'Entrar'}</button>
          <button class="g" onclick="vistaAuth('${esRegistro ? 'in' : 'up'}')">${esRegistro ? 'Ya tengo cuenta' : 'Crear cuenta'}</button>
        </div>
        ${
          esRegistro
            ? ''
            : '<p><a href="#" onclick="olvidoContrasena();return false" style="color:var(--mut)">¿Olvidaste tu contraseña?</a></p>'
        }
      </div>
     </div>
    </div>`;
  if (esRegistro) montarBotonGoogle(true); 
}

const OJO_ABIERTO = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const OJO_TACHADO = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.9 10.9 0 0 1 12 19c-7 0-11-7-11-7a19.8 19.8 0 0 1 5.06-5.94M9.9 4.24A10.9 10.9 0 0 1 12 4c7 0 11 7 11 7a19.7 19.7 0 0 1-3.17 4.19M14.12 14.12a3 3 0 1 1-4.24-4.24"/><path d="M1 1l22 22"/></svg>';

const campoClave = (id, autocomplete) => `
  <div class="campo-clave">
    ${
      autocomplete === 'off'
        ? 
          `<input id="${id}" type="text" class="enmascarado" autocomplete="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore>`
        : `<input id="${id}" type="password" autocomplete="${autocomplete}">`
    }
    <button type="button" class="ojo" onclick="verClave('${id}', this)" aria-label="Mostrar contraseña" aria-pressed="false">${OJO_ABIERTO}</button>
  </div>`;

function verClave(id, boton) {
  const campo = $('#' + id);
  const esCodigo = campo.classList.contains('enmascarado');
  const visible = esCodigo ? !campo.classList.contains('visible') : campo.type === 'password';
  if (esCodigo) campo.classList.toggle('visible', visible);
  else campo.type = visible ? 'text' : 'password';
  boton.innerHTML = visible ? OJO_TACHADO : OJO_ABIERTO;
  boton.setAttribute('aria-pressed', String(visible));
  boton.setAttribute('aria-label', visible ? 'Ocultar contraseña' : 'Mostrar contraseña');
  campo.focus();
}

const selectorRol = (pref, actual) => `
  <label for="${pref}">Rol</label>
  <select id="${pref}" onchange="alElegirRol('${pref}')">
    ${[...new Set([...ROLES_ELEGIBLES, actual])].map((r) => `<option value="${r}" ${r === actual ? 'selected' : ''}>${ETIQUETAS_ROL[r]}</option>`).join('')}
  </select>
  <p id="${pref}-desc" class="mut rol-desc">${esc(DESCRIPCION_ROL[actual])}</p>
  <div id="${pref}-cod" hidden>
    <label for="${pref}-clave">Código de acceso</label>
    ${campoClave(pref + '-clave', 'off')}
  </div>`;

function alElegirRol(pref) {
  const rol = $('#' + pref).value;
  $('#' + pref + '-desc').textContent = DESCRIPCION_ROL[rol];
  $('#' + pref + '-cod').hidden = !ROLES_CON_CODIGO.includes(rol);
}

const mostrarError = (texto) => ($('#err').textContent = texto);

const mostrarPrivacidad = () =>
  abrirModal(`
    <h2>Privacidad</h2>
    <p>Recogemos tu nombre, correo y celular solo para crear tu cuenta, llevar tu saldo de monedas y poder contactarte o pagarte. El número de cuenta se guarda cifrado y nunca se muestra completo. No guardamos datos de tarjeta: los pagos los procesa la pasarela. Puedes pedir la eliminación de tus datos (Ley 1581 de 2012).</p>
    <div class="acts"><button onclick="cerrarModal()">Entendido</button></div>`);

async function registrar() {
  const correo = $('#em').value.trim();
  if (!correoValido(correo)) {
    $('#em').focus();
    return mostrarError(MENSAJE_CORREO);
  }
  try {
    guardarSesion(
      await api('/auth/registro', {
        nombre: $('#nm').value,
        correo,
        celular: $('#ce').value,
        password: $('#pw').value,
        rol: $('#rl').value,
        codigo: $('#rl-clave') ? $('#rl-clave').value : undefined,
      })
    );
  } catch (e) {
    mostrarError(e.message);
  }
}

async function entrar() {
  const dato = $('#em').value.trim();
  if (dato.includes('@') && !correoValido(dato)) {
    $('#em').focus();
    return mostrarError(MENSAJE_CORREO);
  }
  try {
    guardarSesion(await api('/auth/login', { identificador: $('#em').value, password: $('#pw').value }));
  } catch (e) {
    mostrarError(e.message);
  }
}

function olvidoContrasena() {
  abrirModal(`
    <h2>Recuperar contraseña</h2>
    <p class="mut">Escribe el correo de tu cuenta y te enviaremos un enlace para elegir una contraseña nueva.</p>
    <label for="fe">Correo de tu cuenta</label>
    <input id="fe" type="email" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="nombre@gmail.com" onkeydown="if(event.key==='Enter')enviarEnlaceRecuperacion()">
    <div id="fr" role="status"></div>
    <div class="acts">
      <button id="bf" onclick="enviarEnlaceRecuperacion()">Enviar enlace</button>
      <button class="g" onclick="cerrarModal()">Cerrar</button>
    </div>`);
}

async function enviarEnlaceRecuperacion() {
  const boton = $('#bf');
  const correo = $('#fe').value.trim();
  if (!correoValido(correo)) return ($('#fr').innerHTML = `<p class="bad">${MENSAJE_CORREO}</p>`);

  boton.disabled = true;
  boton.textContent = 'Enviando…';
  try {
    const r = await api('/auth/olvide', { correo });
    let html;
    if (!r.correoConfigurado && !r.devToken) {
     
      html = '<p class="bad">El envío de correos aún no está configurado en el servidor, por eso no te llegará nada. Quien administra el sitio debe seguir GUIA-CORREO.md.</p>';
    } else {
      html = `<p class="ok">✉ ${esc(r.mensaje)}</p>`;
    }
    if (r.devToken) {
      html += `<p class="mut">Modo desarrollo (sin correo real):</p>
        <label for="np">Nueva contraseña</label>${campoClave('np', 'new-password')}
        <div class="acts"><button onclick="cambiarContrasena('${r.devToken}')">Cambiar contraseña</button></div>`;
    }
    $('#fr').innerHTML = html;
    boton.textContent = 'Enviar de nuevo';
  } catch (e) {
    $('#fr').innerHTML = e.data && e.data.noRegistrada
      ? `<p class="bad">${esc(e.message)}</p><p class="mut">Revisa que esté bien escrito o crea una cuenta nueva.</p>
         <div class="acts"><button onclick="cerrarModal();vistaAuth('up')">Crear cuenta</button></div>`
      : `<p class="bad">${esc(e.message)}</p>`;
    boton.textContent = 'Enviar enlace';
  }
  boton.disabled = false;
}

async function cambiarContrasena(tokenRecuperacion) {
  try {
    await api('/auth/reset', { token: tokenRecuperacion, password: $('#np').value });
    cerrarModal();
    mostrarAviso('Contraseña actualizada. Ya puedes iniciar sesión.');
  } catch (e) {
    mostrarAviso(e.message);
  }
}

function vistaReset(tokenRecuperacion) {
  abrirModal(`
    <h2>Nueva contraseña</h2>
    <label for="np">Elige tu nueva contraseña (mínimo 8 caracteres)</label>
    ${campoClave('np', 'new-password')}
    <div class="acts">
      <button onclick="cambiarContrasena('${tokenRecuperacion}')">Guardar contraseña</button>
      <button class="g" onclick="cerrarModal()">Cerrar</button>
    </div>`);
}


const LOGO_GOOGLE = `<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;

let googleClientId;

const cargarScriptGoogle = () =>
  new Promise((resolver, rechazar) => {
    if (window.google && google.accounts) return resolver();
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = resolver;
    script.onerror = rechazar;
    document.head.append(script);
  });

async function montarBotonGoogle(esRegistro) {
  const caja = $('#gbtn');
  if (!caja) return;

  const botonRespaldo = (motivo) => {
    caja.innerHTML = `<button type="button" class="gbtn">${LOGO_GOOGLE}<span>Continuar con Google</span></button>`;
    caja.firstChild.onclick = () => mostrarAviso(motivo);
  };

  try {
    if (googleClientId === undefined) googleClientId = (await (await fetch('/api/auth/config')).json()).googleClientId;
  } catch (e) {
    return botonRespaldo('No pudimos conectar con el servidor. Intenta de nuevo.');
  }
  if (!googleClientId) return botonRespaldo('El acceso con Google aún no está configurado (ver GUIA-GOOGLE.md).');

  try {
    await cargarScriptGoogle();
  } catch (e) {
    return botonRespaldo('No se pudo cargar Google. Revisa tu conexión.');
  }

  google.accounts.id.initialize({
    client_id: googleClientId,
    callback: (respuesta) => entrarConGoogle(respuesta.credential),
  });
  google.accounts.id.renderButton(caja, {
    theme: 'filled_black',
    size: 'large',
    shape: 'pill',
    text: esRegistro ? 'signup_with' : 'signin_with',
    locale: 'es',
    width: Math.min(360, caja.clientWidth || 320),
  });
}

async function entrarConGoogle(credencial) {
  try {
    guardarSesion(await api('/auth/google', { credential: credencial }));
  } catch (e) {
    mostrarError(e.message);
  }
}
