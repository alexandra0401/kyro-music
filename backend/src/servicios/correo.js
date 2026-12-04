const config = require('../config');

let transporteSmtp = null;

const correoConfigurado = () => Boolean((config.SMTP_USER && config.SMTP_PASS) || config.RESEND_API_KEY || config.BREVO_API_KEY);

const usarTransporte = (t) => {
  transporteSmtp = t;
};

function obtenerTransporte() {
  if (!transporteSmtp) {
    const nodemailer = require('nodemailer');
    transporteSmtp = nodemailer.createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      secure: config.SMTP_PORT === 465,
      auth: { user: config.SMTP_USER, pass: config.SMTP_PASS },
    });
  }
  return transporteSmtp;
}

const aTexto = (html) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<a [^>]*href="([^"]+)"[^>]*>[^<]*<\/a>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

async function enviarCorreo({ a, asunto, html }) {
  const de = config.MAIL_FROM || config.SMTP_USER;

  if (config.SMTP_USER && config.SMTP_PASS) {
    await obtenerTransporte().sendMail({ from: de, to: a, subject: asunto, html, text: aTexto(html) });
    return true;
  }

  if (config.BREVO_API_KEY) {
    const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(de || '');
    const remitente = m ? { name: m[1].replace(/^"|"$/g, '') || 'Kyro Music', email: m[2] } : { name: 'Kyro Music', email: de };
    const respuesta = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': config.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: remitente, to: [{ email: a }], subject: asunto, htmlContent: html, textContent: aTexto(html) }),
    });
    if (!respuesta.ok) throw new Error('Brevo respondió ' + respuesta.status + ': ' + (await respuesta.text()));
    return true;
  }

  if (config.RESEND_API_KEY) {
    const respuesta = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${config.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: de, to: [a], subject: asunto, html, text: aTexto(html) }),
    });
    if (!respuesta.ok) throw new Error('Resend respondió ' + respuesta.status + ': ' + (await respuesta.text()));
    return true;
  }

  console.log(`[correo SIN CONFIGURAR] Para: ${a} · ${asunto}\n${aTexto(html)}`);
  return false;
}

const escapar = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function plantillaCorreo({ titulo, texto, boton, enlace, pie }) {
  return `<div style="background:#140a0a;padding:28px 12px;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:480px;margin:0 auto;background:#1b0f0a;border:1px solid #7c3638;border-radius:14px;padding:26px;color:#e6e2d7">
    <div style="font-size:26px;font-weight:bold;letter-spacing:2px;color:#e8a33a;text-align:center;margin-bottom:18px">KYRO MUSIC</div>
    <p style="font-size:17px;margin:0 0 10px"><b>${escapar(titulo)}</b></p>
    <p style="font-size:15px;line-height:1.5;margin:0 0 22px">${escapar(texto)}</p>
    <p style="text-align:center;margin:0 0 22px"><a href="${escapar(enlace)}" style="background:#e8a33a;color:#2a1100;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px;display:inline-block">${escapar(boton)}</a></p>
    <p style="font-size:12px;color:#b49a8c;margin:0 0 6px">Si el botón no funciona, copia este enlace en tu navegador:<br><a href="${escapar(enlace)}" style="color:#e8a33a;word-break:break-all">${escapar(enlace)}</a></p>
    <p style="font-size:12px;color:#b49a8c;margin:0">${escapar(pie)}</p>
  </div>
</div>`;
}

module.exports = { enviarCorreo, correoConfigurado, plantillaCorreo, usarTransporte };
