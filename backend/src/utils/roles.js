const ROLES = ['oyente', 'artista', 'soporte', 'finanzas', 'admin'];

const ETIQUETAS_ROL = {
  oyente: 'Oyente',
  artista: 'Artista',
  soporte: 'Soporte',
  finanzas: 'Finanzas',
  admin: 'Administrador',
};

const DESCRIPCIONES_ROL = {
  oyente: 'Escucha música, juega y gana monedas.',
  artista: 'Sube sus canciones y ve sus reproducciones.',
  soporte: 'Atiende usuarios y suspende cuentas. Lo asigna el administrador.',
  finanzas: 'Ve la economía, los pagos y las cuentas. Lo asigna el administrador.',
  admin: 'Control total del sitio. Requiere código.',
};

const ROLES_CON_CODIGO = ['admin'];
const ROLES_ASIGNADOS = ['soporte', 'finanzas'];

module.exports = { ROLES, ETIQUETAS_ROL, DESCRIPCIONES_ROL, ROLES_CON_CODIGO, ROLES_ASIGNADOS };
