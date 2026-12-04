const ES_PRODUCCION = process.env.NODE_ENV === 'production';
const PUERTO = process.env.PORT || 3000;

module.exports = {
  ES_PRODUCCION,
  PUERTO,

  APP_URL: (process.env.APP_URL || `http://localhost:${PUERTO}`).replace(/\/$/, ''),

  TRUST_PROXY: process.env.TRUST_PROXY || '',

  JWT_SECRET: process.env.JWT_SECRET || (ES_PRODUCCION ? '' : 'dev-secret-cambiar'),
  DATA_KEY: process.env.DATA_KEY || (ES_PRODUCCION ? '' : 'dev-data-key-cambiar'),

  ADMIN_EMAIL: process.env.ADMIN_EMAIL || 'admin@kyro.com',
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || (ES_PRODUCCION ? '' : 'Admin#2026'),

  CODIGO_ADMIN: process.env.CODIGO_ADMIN || (ES_PRODUCCION ? '' : 'Admin-2026'),

  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',

  PASARELA: process.env.PASARELA || 'sandbox',
  PERMITIR_PASARELA_PRUEBA: process.env.PERMITIR_PASARELA_PRUEBA === '1',
  GATEWAY_SECRET: process.env.GATEWAY_SECRET || (ES_PRODUCCION ? '' : 'dev-gateway-secret'),
  WOMPI_PUBLIC_KEY: process.env.WOMPI_PUBLIC_KEY || '',
  WOMPI_INTEGRITY_SECRET: process.env.WOMPI_INTEGRITY_SECRET || '',
  WOMPI_EVENTS_SECRET: process.env.WOMPI_EVENTS_SECRET || '',

  JAMENDO_CLIENT_ID: process.env.JAMENDO_CLIENT_ID || '',
  JAMENDO_LICENCIA_COMERCIAL: process.env.JAMENDO_LICENCIA_COMERCIAL === '1',

  SMTP_HOST: process.env.SMTP_HOST || 'smtp.gmail.com',
  SMTP_PORT: Number(process.env.SMTP_PORT) || 465,
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: (process.env.SMTP_PASS || '').replace(/\s/g, ''),
  RESEND_API_KEY: process.env.RESEND_API_KEY || '',
  BREVO_API_KEY: process.env.BREVO_API_KEY || '',
  MAIL_FROM: process.env.MAIL_FROM || '',

  LIMITE_AUTH: Number(process.env.LIMITE_AUTH) || 30,

  DEV_MODE: !ES_PRODUCCION && process.env.DEV_MODE === '1',

  DB_HOST: process.env.DB_HOST || 'localhost',
  DB_PORT: Number(process.env.DB_PORT) || 3306,
  DB_USER: process.env.DB_USER || 'root',
  DB_PASSWORD: process.env.DB_PASSWORD || '',
  DB_NAME: process.env.DB_NAME || 'kyro',
  DB_SSL: process.env.DB_SSL === '1',
  DB_REINICIAR: process.env.DB_REINICIAR === '1',
  AUDIO_DIR: process.env.AUDIO_DIR || null,
};

module.exports.validarConfiguracion = function validarConfiguracion(c = module.exports) {
  const errores = [];
  const avisos = [];
  if (!c.ES_PRODUCCION) {
    if (c.PASARELA === 'sandbox') avisos.push('Pasarela de PRUEBA activa: las recargas son simuladas y no cobran dinero real.');
    if (c.PASARELA === 'wompi' && !(c.WOMPI_PUBLIC_KEY && c.WOMPI_INTEGRITY_SECRET && c.WOMPI_EVENTS_SECRET)) {
      avisos.push('Faltan las llaves de Wompi en .env: las recargas no funcionarán hasta ponerlas (ver GUIA-PAGOS.md).');
    }
    if (c.JAMENDO_CLIENT_ID && !c.JAMENDO_LICENCIA_COMERCIAL) {
      avisos.push('Jamendo activo en modo NO comercial: sirve para probar, pero no puedes publicar con cobros reales sin su licencia (ver MUSICA-API.md).');
    }
    return { errores, avisos };
  }

  const debil = (v) => !v || v.length < 24;
  if (debil(c.JWT_SECRET)) errores.push('JWT_SECRET es obligatorio (mínimo 24 caracteres aleatorios).');
  if (debil(c.DATA_KEY)) errores.push('DATA_KEY es obligatorio (mínimo 24 caracteres aleatorios).');
  if (!c.ADMIN_PASSWORD || c.ADMIN_PASSWORD.length < 10 || c.ADMIN_PASSWORD === 'Admin#2026') {
    errores.push('ADMIN_PASSWORD es obligatorio, de mínimo 10 caracteres y distinto del de ejemplo.');
  }
  if (!c.CODIGO_ADMIN || c.CODIGO_ADMIN.length < 8 || c.CODIGO_ADMIN === 'Admin-2026') {
    errores.push('CODIGO_ADMIN es obligatorio, de mínimo 8 caracteres y distinto del de ejemplo.');
  }
  if (!c.APP_URL.startsWith('https://')) errores.push('APP_URL debe ser la dirección pública con https://');

  if (c.PASARELA === 'sandbox') {
    if (c.PERMITIR_PASARELA_PRUEBA) avisos.push('Pasarela de PRUEBA en producción: las recargas NO cobran dinero real (cualquiera puede conseguir monedas gratis).');
    else errores.push('PASARELA=sandbox es solo de prueba. Para publicar con ella pon PERMITIR_PASARELA_PRUEBA=1, o usa PASARELA=wompi con tus llaves.');
  } else if (c.PASARELA === 'wompi') {
    if (!c.WOMPI_PUBLIC_KEY || !c.WOMPI_INTEGRITY_SECRET || !c.WOMPI_EVENTS_SECRET) {
      errores.push('Faltan WOMPI_PUBLIC_KEY, WOMPI_INTEGRITY_SECRET y/o WOMPI_EVENTS_SECRET.');
    }
  } else {
    errores.push('PASARELA debe ser "wompi" (o "sandbox" solo en pruebas).');
  }

  if (c.JAMENDO_CLIENT_ID && !c.JAMENDO_LICENCIA_COMERCIAL) {
    errores.push('Jamendo está activado (JAMENDO_CLIENT_ID) pero falta la licencia comercial: su API gratuita es solo no comercial. Pídela a licensing@jamendo.com y entonces pon JAMENDO_LICENCIA_COMERCIAL=1 (ver MUSICA-API.md).');
  }

  if (!c.GOOGLE_CLIENT_ID) avisos.push('GOOGLE_CLIENT_ID vacío: el botón "Continuar con Google" no funcionará.');
  if (!((c.SMTP_USER && c.SMTP_PASS) || c.RESEND_API_KEY)) avisos.push('Correo sin configurar (SMTP_USER/SMTP_PASS o RESEND_API_KEY): no se enviarán correos de recuperación de contraseña.');
  if (!c.TRUST_PROXY) avisos.push('TRUST_PROXY vacío: si usas un hosting con proxy, ponlo en 1 para limitar intentos por IP real.');
  return { errores, avisos };
};
