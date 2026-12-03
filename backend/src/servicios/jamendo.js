const config = require('../config');
const { crearError } = require('../utils/errores');

const URL_BASE = 'https://api.jamendo.com/v3.0';
const SEGUNDOS_ESPERA = 10;

function esUrlDeJamendo(texto) {
  try {
    const u = new URL(texto);
    return u.protocol === 'https:' && (u.hostname === 'jamendo.com' || u.hostname.endsWith('.jamendo.com'));
  } catch {
    return false;
  }
}

function disponibilidad() {
  if (!config.JAMENDO_CLIENT_ID) {
    return { ok: false, estado: 503, motivo: 'Jamendo no está configurado: falta JAMENDO_CLIENT_ID en el archivo .env.' };
  }
  if (config.ES_PRODUCCION && !config.JAMENDO_LICENCIA_COMERCIAL) {
    return { ok: false, estado: 403, motivo: 'Jamendo está bloqueado en producción hasta tener su licencia comercial (JAMENDO_LICENCIA_COMERCIAL=1).' };
  }
  return { ok: true };
}

async function pedir(ruta, parametros) {
  const estado = disponibilidad();
  if (!estado.ok) throw crearError(estado.estado, estado.motivo);

  const url = new URL(URL_BASE + ruta);
  url.search = new URLSearchParams({ client_id: config.JAMENDO_CLIENT_ID, format: 'json', ...parametros }).toString();

  let respuesta;
  try {
    respuesta = await fetch(url, { signal: AbortSignal.timeout(SEGUNDOS_ESPERA * 1000) });
  } catch {
    throw crearError(502, 'No se pudo conectar con Jamendo. Intenta de nuevo en un momento.');
  }
  if (!respuesta.ok) throw crearError(502, 'Jamendo respondió con un error (' + respuesta.status + ').');

  const datos = await respuesta.json().catch(() => null);
  if (!datos || !datos.headers || datos.headers.status !== 'success') {
    throw crearError(502, 'Jamendo rechazó la consulta: ' + ((datos && datos.headers && datos.headers.error_message) || 'respuesta no válida'));
  }
  return datos.results || [];
}

const normalizar = (t) => ({
  idExterno: String(t.id),
  titulo: String(t.name || '').trim(),
  artista: String(t.artist_name || '').trim(),
  album: String(t.album_name || '').trim(),
  duracion: Number(t.duration) || 0,
  audio: t.audio || '',
  imagen: t.image || t.album_image || '',
  enlace: t.shareurl || '',
});

async function buscarCanciones({ texto = '', tags = '', limite = 20 }) {
  const parametros = { limit: String(Math.min(Math.max(+limite || 20, 1), 50)), audioformat: 'mp32' };
  if (texto) parametros.search = texto;
  if (tags) parametros.tags = tags;
  const resultados = await pedir('/tracks/', parametros);
  return resultados.map(normalizar).filter((c) => c.idExterno && c.titulo && esUrlDeJamendo(c.audio));
}

async function obtenerCancion(idExterno) {
  const resultados = await pedir('/tracks/', { id: String(idExterno), audioformat: 'mp32' });
  return resultados.length ? normalizar(resultados[0]) : null;
}

module.exports = { buscarCanciones, obtenerCancion, disponibilidad, esUrlDeJamendo };
