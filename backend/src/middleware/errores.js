const rutaNoEncontrada = (req, res) => res.status(404).json({ error: 'Ruta no encontrada' });

function manejarErrores(error, req, res, next) {
  if (!error.status) console.error(error);
  res.status(error.status || 500).json({
    error: error.status ? error.message : 'Error interno del servidor',
    ...(error.extra || {}),
  });
}

module.exports = { rutaNoEncontrada, manejarErrores };