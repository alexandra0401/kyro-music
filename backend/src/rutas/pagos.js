const express = require('express');
const crypto = require('crypto');
const { db, transaccion, moverMonedas } = require('../db');
const config = require('../config');
const { crearError } = require('../utils/errores');
const { firmaHmac, sha256, textosIguales } = require('../utils/ayudas');
const { autenticar } = require('../middleware/auth');

const router = express.Router();

const METODOS_VALIDOS = ['TARJETA', 'NEQUI', 'PSE', 'BANCOLOMBIA'];
const esWompi = config.PASARELA === 'wompi';
const wompiConfigurado = Boolean(config.WOMPI_PUBLIC_KEY && config.WOMPI_INTEGRITY_SECRET && config.WOMPI_EVENTS_SECRET);

router.post('/checkout', autenticar, async (req, res) => {
  const paquete = await db.prepare('SELECT * FROM paquetes WHERE id = ?').get(+req.body?.paqueteId);
  if (!paquete) throw crearError(404, 'Paquete no encontrado.');
  if (esWompi && !wompiConfigurado) {
    throw crearError(503, 'Las recargas aún no están disponibles: falta configurar la pasarela de pagos.');
  }

  const referencia = 'KYRO-' + crypto.randomBytes(6).toString('hex').toUpperCase();
  await db.prepare('INSERT INTO pagos(referencia, id_usuario, id_paquete, monto_cop) VALUES(?,?,?,?)').run(
    referencia,
    req.user.id_usuario,
    paquete.id,
    paquete.precio_cop
  );

  const orden = { referencia, monto: paquete.precio_cop, monedas: paquete.monedas };

  if (esWompi) {
    const centavos = paquete.precio_cop * 100;
    const params = new URLSearchParams({
      'public-key': config.WOMPI_PUBLIC_KEY,
      currency: 'COP',
      'amount-in-cents': String(centavos),
      reference: referencia,
      'signature:integrity': sha256(`${referencia}${centavos}COP${config.WOMPI_INTEGRITY_SECRET}`),
      'redirect-url': `${config.APP_URL}/#pago=${referencia}`,
    });
    orden.urlPago = 'https://checkout.wompi.co/p/?' + params.toString();
  } else {
    orden.sandbox = true;
    orden.pasarela = '/sandbox-gateway/charge';
  }
  res.json(orden);
});

async function registrarResultado({ ref, aprobado, gatewayId, metodo, montoCop }) {
  await transaccion(async () => {
    const pago = await db
      .prepare(
        `SELECT pg.*, k.monedas
           FROM pagos pg
           JOIN paquetes k ON k.id = pg.id_paquete
          WHERE referencia = ?`
      )
      .get(ref);
    if (!pago || pago.estado !== 'PENDIENTE') return;

    const montoCorrecto = montoCop === undefined || montoCop === pago.monto_cop;
    if (aprobado && !montoCorrecto) {
      console.error(`[pagos] El monto pagado (${montoCop}) no coincide con la orden ${ref} (${pago.monto_cop}). No se acreditó.`);
    }
    const acreditar = aprobado && montoCorrecto;

    await db.prepare('UPDATE pagos SET estado = ?, id_pasarela = ?, metodo = ? WHERE referencia = ?').run(
      acreditar ? 'APROBADO' : 'RECHAZADO',
      gatewayId || null,
      METODOS_VALIDOS.includes(metodo) ? metodo : null,
      ref
    );
    if (acreditar) {
      await moverMonedas(pago.id_usuario, pago.monedas, 'COMPRA', `Recarga ${pago.monedas} monedas (${metodo || 'pasarela'})`, 'pay:' + ref);
    }
  });
}

if (esWompi) {
  const METODO_WOMPI = { CARD: 'TARJETA', NEQUI: 'NEQUI', PSE: 'PSE', BANCOLOMBIA_TRANSFER: 'BANCOLOMBIA', BANCOLOMBIA_COLLECT: 'BANCOLOMBIA' };

  router.post('/wompi', async (req, res) => {
    if (!wompiConfigurado) throw crearError(503, 'Pasarela sin configurar.');
    const evento = req.body || {};
    const propiedades = evento.signature?.properties || [];
    const valores = propiedades.map((ruta) => String(ruta.split('.').reduce((o, k) => (o ? o[k] : undefined), evento.data) ?? ''));
    const esperado = sha256(valores.join('') + evento.timestamp + config.WOMPI_EVENTS_SECRET);
    if (!propiedades.length || !textosIguales(String(evento.signature?.checksum || '').toLowerCase(), esperado)) {
      throw crearError(401, 'Firma inválida.');
    }

    const t = evento.data?.transaction;
    if (evento.event === 'transaction.updated' && t && t.status !== 'PENDING') {
      await registrarResultado({
        ref: t.reference,
        aprobado: t.status === 'APPROVED',
        gatewayId: t.id,
        metodo: METODO_WOMPI[t.payment_method_type],
        montoCop: t.currency === 'COP' ? t.amount_in_cents / 100 : -1,
      });
    }
    res.json({ ok: true });
  });
}

if (!esWompi) {
  router.post('/webhook', async (req, res) => {
    const firmaEsperada = firmaHmac(config.GATEWAY_SECRET, req.cuerpoCrudo || '');
    if (!textosIguales(String(req.headers['x-signature'] || ''), firmaEsperada)) throw crearError(401, 'Firma inválida.');

    const { ref, status, gatewayId, metodo } = req.body;
    await registrarResultado({ ref, aprobado: status === 'APPROVED', gatewayId, metodo });
    res.json({ ok: true });
  });
}

router.post('/:ref/cancelar', autenticar, async (req, res) => {
  await db.prepare("UPDATE pagos SET estado = 'CANCELADO' WHERE referencia = ? AND id_usuario = ? AND estado = 'PENDIENTE'").run(
    req.params.ref,
    req.user.id_usuario
  );
  res.json({ ok: true });
});

router.get('/:ref', autenticar, async (req, res) => {
  const pago = await db
    .prepare(
      `SELECT p.referencia, p.estado, p.monto_cop monto, k.monedas
         FROM pagos p JOIN paquetes k ON k.id = p.id_paquete
        WHERE p.referencia = ? AND p.id_usuario = ?`
    )
    .get(req.params.ref, req.user.id_usuario);
  if (!pago) return res.status(404).json({ error: 'Pago no encontrado' });
  res.json(pago);
});

module.exports = router;
