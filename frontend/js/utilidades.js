const $ = (selector) => document.querySelector(selector);

const esc = (texto) =>
  String(texto).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const dinero = (n) => '$' + n.toLocaleString('es-CO') + ' COP';
const generarId = () =>
  crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2);

async function api(ruta, cuerpo, metodo) {
  const respuesta = await fetch('/api' + ruta, {
    method: metodo || (cuerpo ? 'POST' : 'GET'),
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: 'Bearer ' + token } : {}),
      ...(paseAdmin ? { 'x-pase-admin': paseAdmin } : {}),
    },
    body: cuerpo && JSON.stringify(cuerpo),
  });
  const datos = await respuesta.json().catch(() => ({}));

  if (respuesta.status === 401 && token && !ruta.startsWith('/auth')) return cerrarSesion(true);

  if (respuesta.status === 403 && datos.codigoAdmin) guardarPase(null); // el pase venció: se vuelve a pedir el código
  if (!respuesta.ok) {
    throw Object.assign(new Error(datos.error || 'Error'), { data: datos, status: respuesta.status });
  }
  return datos;
}

const mostrarAviso = (texto) => {
  const aviso = document.createElement('div');
  aviso.textContent = texto;
  $('#toast').append(aviso);
  setTimeout(() => aviso.remove(), 4000);
};

const abrirModal = (html) => {
  $('#m').innerHTML = '<div class="box">' + html + '</div>';
  $('#m').classList.add('on');
};
const cerrarModal = () => $('#m').classList.remove('on');

const portada = (color, letra) =>
  `<div class="cv" style="background:linear-gradient(135deg,${color},#2a0d0d)">${esc(letra)}</div>`;

$('#m').addEventListener('click', (evento) => {
  if (evento.target.id === 'm' && !(sonando && sonando.animando)) cerrarModal();
});

const iniciales = (nombre) => {
  const palabras = String(nombre).trim().split(/\s+/).filter(Boolean);
  const letras = palabras.length > 1 ? palabras[0][0] + palabras[palabras.length - 1][0] : (palabras[0] || '?').slice(0, 2);
  return letras.toUpperCase();
};

const colorAvatar = (nombre) => {
  let suma = 0;
  for (const letra of String(nombre)) suma = (suma * 31 + letra.charCodeAt(0)) % 360;
  return `hsl(${suma} 45% 38%)`;
};

const avatar = (nombre, grande) =>
  `<span class="avatar ${grande ? 'avatar-grande' : ''}" style="background:${colorAvatar(nombre)}" aria-hidden="true">${esc(iniciales(nombre))}</span>`;

const MONEDA = '<i class="mon" aria-hidden="true"></i>';

function animarMonedas(cantidad) {
  if (!(cantidad > 0)) return;
  const capa = document.createElement('div');
  capa.className = 'lluvia';
  capa.setAttribute('aria-hidden', 'true');

  const cuantas = Math.min(24, 8 + cantidad);
  let html = '';
  for (let i = 0; i < cuantas; i++) {
    html += `<i class="moneda" style="left:${Math.random() * 96 + 2}%;animation-delay:${(Math.random() * 0.9).toFixed(2)}s;--t:${(0.8 + Math.random() * 0.7).toFixed(2)}rem;--g:${Math.round(Math.random() * 360)}deg"></i>`;
  }
  capa.innerHTML = html + `<div class="premio"><span class="moneda-grande"><i class="mon"></i></span> +${cantidad}<small>${cantidad === 1 ? 'moneda' : 'monedas'}</small></div>`;
  document.body.append(capa);
  setTimeout(() => capa.remove(), 3000);
  mostrarAvisoLector(`Recibiste ${cantidad} ${cantidad === 1 ? 'moneda' : 'monedas'}`);

  const etiqueta = $('#coins');
  if (!etiqueta) return;
  const final = usuario.saldo;
  const inicio = Math.max(0, final - cantidad);
  const inicioTiempo = performance.now();
  etiqueta.classList.add('pulso');
  const paso = (ahora) => {
    const avance = Math.min(1, (ahora - inicioTiempo - 500) / 1200); // empieza medio segundo después
    const valor = avance <= 0 ? inicio : Math.round(inicio + (final - inicio) * avance);
    if ($('#coins')) $('#coins').textContent = valor + ' MONEDAS';
    if (avance < 1) requestAnimationFrame(paso);
    else if ($('#coins')) $('#coins').classList.remove('pulso');
  };
  requestAnimationFrame(paso);
}

const MENSAJE_CORREO = 'Escribe un correo válido, con @ y su dominio (por ejemplo nombre@gmail.com).';
const correoValido = (c) => c.length <= 254 && /^[a-z0-9._%+-]+@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(c) && !c.includes('..');

const mostrarAvisoLector = (texto) => {
  const t = $('#toast');
  if (t) t.setAttribute('aria-label', texto);
};

const fechaHora = (fechaBD) =>
  fechaBD
    ? new Date(fechaBD.replace(' ', 'T') + 'Z').toLocaleString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })
    : '—';
