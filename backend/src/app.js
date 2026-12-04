require('express-async-errors');
const express = require('express');
const path = require('path');
const config = require('./config');
const { rutaNoEncontrada, manejarErrores } = require('./middleware/errores');

const app = express();

if (config.TRUST_PROXY) app.set('trust proxy', /^\d+$/.test(config.TRUST_PROXY) ? Number(config.TRUST_PROXY) : config.TRUST_PROXY);
app.disable('x-powered-by');

app.get('/healthz', (req, res) => res.type('text').send('ok'));

if (config.ES_PRODUCCION) {
  app.use((req, res, next) => (req.secure ? next() : res.redirect(301, config.APP_URL + req.originalUrl)));
}

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    ...(config.ES_PRODUCCION ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
  });
  next();
});

app.use(express.json({ verify: (req, res, buffer) => (req.cuerpoCrudo = buffer) }));

app.use('/api/auth', require('./rutas/auth'));
app.use('/api/juego', require('./rutas/juego'));
app.use('/api/pagos', require('./rutas/pagos'));
app.use('/api/admin', require('./rutas/admin'));
app.use('/api/artista', require('./rutas/artista'));
app.use('/api/jamendo', require('./rutas/jamendo'));
app.use('/api', require('./rutas/cuenta'));
app.use('/api', require('./rutas/catalogo'));
app.use('/api', require('./rutas/rocola'));

if (config.PASARELA === 'sandbox') app.use('/sandbox-gateway', require('./rutas/pasarela-sandbox'));

app.use('/api', rutaNoEncontrada);

app.use(express.static(path.join(__dirname, '..', '..', 'frontend')));

app.use(manejarErrores);

module.exports = app;
