const express = require('express');
const crypto = require('crypto');
const { db } = require('../db');
const config = require('../config');
const { firmaHmac } = require('../utils/ayudas');

const router = express.Router();

const BANCOS = [
  { id: 'BANCO_OK', nombre: 'Banco de pruebas (aprueba)' },
  { id: 'BANCO_FAIL', nombre: 'Banco de pruebas (rechaza)' },
  { id: 'BANCO_CANCEL', nombre: 'Banco de pruebas (cancelas en el banco)' },
];

router.get('/bancos', async (req, res) => res.json(BANCOS));

function decidirTarjeta({ number, exp, cvv }) {
  const numero = String(number || '').replace(/\s/g, '');
  const datosValidos = /^\d{16}$/.test(numero) && /^\d{2}\/\d{2}$/.test(exp || '') && /^\d{3,4}$/.test(cvv || '');
  if (!datosValidos) return { invalido: 'Revisa los datos de la tarjeta.' };

  if (numero === '4242424242424242') return { aprobado: true, mensaje: 'Pago aprobado' };
  if (numero === '4000000000009995') return { aprobado: false, mensaje: 'Fondos insuficientes' };
  return { aprobado: false, mensaje: 'Tarjeta rechazada' };
}

function decidirNequi({ celular }) {
  const numero = String(celular || '').replace(/\s/g, '');
  if (!/^3\d{9}$/.test(numero)) return { invalido: 'Escribe un celular válido de 10 dígitos (empieza por 3).' };

  if (numero === '3001234567') return { aprobado: true, mensaje: 'Pago aprobado en Nequi' };
  if (numero === '3009999999') return { aprobado: false, mensaje: 'Fondos insuficientes en Nequi' };
  if (numero === '3000000000') return { aprobado: false, mensaje: 'Pago rechazado en Nequi' };
  return { aprobado: false, mensaje: 'Ese número no está registrado en Nequi' };
}

function decidirPse({ banco, tipoPersona, documento }) {
  const bancoElegido = BANCOS.find((b) => b.id === banco);
  if (!bancoElegido) return { invalido: 'Elige un banco.' };
  if (!['PN', 'PJ'].includes(tipoPersona) || !/^\d{5,12}$/.test(String(documento || ''))) {
    return { invalido: 'Revisa el tipo de persona y el documento (5 a 12 dígitos).' };
  }

  if (bancoElegido.id === 'BANCO_OK') return { aprobado: true, mensaje: 'Pago aprobado por PSE' };
  if (bancoElegido.id === 'BANCO_CANCEL') return { aprobado: false, mensaje: 'Cancelaste el pago en el banco' };
  return { aprobado: false, mensaje: 'El banco rechazó el pago' };
}

function decidir(metodo, datos) {
  if (metodo === 'TARJETA') return decidirTarjeta(datos.card);
  if (metodo === 'NEQUI') return decidirNequi(datos.nequi);
  if (metodo === 'PSE') return decidirPse(datos.pse);
  return { invalido: 'Medio de pago no soportado.' };
}

router.post('/charge', async (req, res) => {
  try {
    const { ref, metodo = 'TARJETA', card = {}, nequi = {}, pse = {} } = req.body || {};
    const decision = decidir(metodo, { card, nequi, pse });

    if (decision.invalido) return res.status(400).json({ status: 'INVALID', mensaje: decision.invalido });

    const ordenPendiente = await db.prepare("SELECT 1 FROM pagos WHERE referencia = ? AND estado = 'PENDIENTE'").get(ref);
    if (!ordenPendiente) return res.status(404).json({ status: 'INVALID', mensaje: 'Orden no disponible.' });

    const status = decision.aprobado ? 'APPROVED' : 'DECLINED';
    const aviso = JSON.stringify({ ref, status, metodo, gatewayId: 'sbx_' + crypto.randomBytes(5).toString('hex') });
    const firma = firmaHmac(config.GATEWAY_SECRET, aviso);

    const respuestaWebhook = await fetch(`${req.protocol}://${req.get('host')}/api/pagos/webhook`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-signature': firma },
      body: aviso,
    });

    res.json({ status, mensaje: decision.mensaje, metodo, notificado: respuestaWebhook.ok });
  } catch (error) {
    res.status(500).json({ status: 'ERROR', mensaje: 'Error de la pasarela' });
  }
});

module.exports = router;
