
let token = null; 
try {
  token = localStorage.getItem('kyro_t');
} catch (e) {
 
}
let usuario = null; 

let catalogo = null;   
let vista = 'rocola';  
let busqueda = '';   
let generoSel = null;  

let sonando = null;     
let temporizadorVinilo = null;
let temporizadorBusqueda = null; 
const audio = new Audio();    

let partida = null;   


let orden = null;   
let bancos = [];    

const ETIQUETAS_ROL = { oyente: 'Oyente', artista: 'Artista', soporte: 'Soporte', finanzas: 'Finanzas', admin: 'Administrador' };
const PANEL_POR_ROL = { admin: 'Gestión', soporte: 'Gestión', finanzas: 'Gestión', artista: 'Mi música' };
const DESCRIPCION_ROL = {
  oyente: 'Escucha música, juega y gana monedas.',
  artista: 'Sube sus canciones y ve sus reproducciones.',
  soporte: 'Atiende usuarios y suspende cuentas. Lo asigna el administrador.',
  finanzas: 'Ve la economía, los pagos y las cuentas. Lo asigna el administrador.',
  admin: 'Control total del sitio. Requiere código.',
};
const ROLES_CON_CODIGO = ['admin'];
const ROLES_ELEGIBLES = ['oyente', 'artista', 'admin']; 

let paseAdmin = null;
try {
  paseAdmin = sessionStorage.getItem('kyro_pase');
} catch (e) {}
const guardarPase = (valor) => {
  paseAdmin = valor || null;
  try {
    valor ? sessionStorage.setItem('kyro_pase', valor) : sessionStorage.removeItem('kyro_pase');
  } catch (e) {}
};
let subPanel = null; 
