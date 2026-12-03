const cache = new Map();
const NOTAS = [261.6, 293.7, 329.6, 392, 440, 523.3];

const FRECUENCIA_MUESTREO = 22050;
const DURACION_MAXIMA = 30;
const DURACION_NOTA = 0.3;

function generarWav(cancion) {
  if (cache.has(cancion.id_cancion)) return cache.get(cancion.id_cancion);

  const segundos = Math.min(cancion.duracion, DURACION_MAXIMA);
  const totalMuestras = FRECUENCIA_MUESTREO * segundos;
  const bytesAudio = totalMuestras * 2;
  const archivo = Buffer.alloc(44 + bytesAudio);

  archivo.write('RIFF', 0);
  archivo.writeUInt32LE(36 + bytesAudio, 4);
  archivo.write('WAVEfmt ', 8);
  archivo.writeUInt32LE(16, 16);
  archivo.writeUInt16LE(1, 20);
  archivo.writeUInt16LE(1, 22);
  archivo.writeUInt32LE(FRECUENCIA_MUESTREO, 24);
  archivo.writeUInt32LE(FRECUENCIA_MUESTREO * 2, 28);
  archivo.writeUInt16LE(2, 32);
  archivo.writeUInt16LE(16, 34);
  archivo.write('data', 36);
  archivo.writeUInt32LE(bytesAudio, 40);

  for (let i = 0; i < totalMuestras; i++) {
    const t = i / FRECUENCIA_MUESTREO;
    const numeroNota = Math.floor(t / DURACION_NOTA);
    const indice = (cancion.id_cancion * 7 + numeroNota * 3 + (numeroNota % 4 === 3 ? 2 : 0)) % 6;
    const frecuencia = NOTAS[indice];
    const tiempoEnNota = t % DURACION_NOTA;
    const envolvente = Math.exp(-tiempoEnNota * 6);
    const onda = 2 * Math.abs(2 * ((t * frecuencia) % 1) - 1) - 1;
    archivo.writeInt16LE(Math.round(onda * envolvente * 9000), 44 + i * 2);
  }

  cache.set(cancion.id_cancion, archivo);
  return archivo;
}

module.exports = { generarWav };
