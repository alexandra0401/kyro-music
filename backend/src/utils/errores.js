
function crearError(status, mensaje, extra) {
  return Object.assign(new Error(mensaje), { status, extra });
}

module.exports = { crearError };

const asincrono = (funcion) => (req, res, next) => Promise.resolve(funcion(req, res, next)).catch(next);

module.exports.asincrono = asincrono;

