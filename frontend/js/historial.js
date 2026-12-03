let histMovimientos = []; 
let histFiltro = { tipo: 'todo', dia: null }; 
let histMes = null; 

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const DIAS_SEMANA = ['L', 'M', 'X', 'J', 'V', 'S', 'D']; 

const dosDigitos = (n) => String(n).padStart(2, '0');
const claveDia = (f) => `${f.getFullYear()}-${dosDigitos(f.getMonth() + 1)}-${dosDigitos(f.getDate())}`;
const desdeClave = (k) => new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
const sumarDias = (f, n) => new Date(f.getFullYear(), f.getMonth(), f.getDate() + n);

function nombreDia(k) {
  const hoy = new Date();
  if (k === claveDia(hoy)) return 'Hoy';
  if (k === claveDia(sumarDias(hoy, -1))) return 'Ayer';
  return desdeClave(k).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

async function vistaHistorial() {
  const crudos = await api('/historial');
  histMovimientos = crudos.map((m) => {
    const f = new Date(m.fecha.replace(' ', 'T') + 'Z');
    return { ...m, dia: claveDia(f), hora: f.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', hour12: true }) };
  });
  histFiltro = { tipo: 'todo', dia: null };
  histMes = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

  $('#v').innerHTML = `
    <div class="panel">
      <h3>HISTORIAL DE MOVIMIENTOS</h3>
      <div class="hist-barra">
        <div class="calendario-caja">
          <button class="g" id="btn-cal" onclick="alternarCalendario(event)" aria-haspopup="dialog" aria-expanded="false" aria-controls="cal">
            📅 <span id="cal-texto">Todos los días</span> ▾
          </button>
          <div class="calendario" id="cal" role="dialog" aria-label="Calendario" hidden onclick="event.stopPropagation()"></div>
        </div>
        <div class="chips" role="group" aria-label="Rangos rápidos">
          ${[['todo', 'Todo'], ['hoy', 'Hoy'], ['ayer', 'Ayer'], ['7', 'Últimos 7 días'], ['30', 'Últimos 30 días']]
            .map(([t, texto]) => `<button class="chip" data-t="${t}" onclick="filtrarHistorial('${t}')">${texto}</button>`)
            .join('')}
        </div>
      </div>
      <div id="hist-resumen" class="stats" style="margin:1rem 0"></div>
      <div id="hist-lista" aria-live="polite"></div>
    </div>`;
  listarHistorial();
}

function filtrarHistorial(tipo, dia) {
  histFiltro = { tipo, dia: tipo === 'dia' ? dia : null };
  if (tipo === 'dia') histMes = new Date(desdeClave(dia).getFullYear(), desdeClave(dia).getMonth(), 1);
  cerrarCalendario();
  listarHistorial();
}

function movimientosFiltrados() {
  const hoy = new Date();
  const { tipo, dia } = histFiltro;
  if (tipo === 'hoy') return histMovimientos.filter((m) => m.dia === claveDia(hoy));
  if (tipo === 'ayer') return histMovimientos.filter((m) => m.dia === claveDia(sumarDias(hoy, -1)));
  if (tipo === '7' || tipo === '30') {
    const desde = claveDia(sumarDias(hoy, -(Number(tipo) - 1)));
    return histMovimientos.filter((m) => m.dia >= desde);
  }
  if (tipo === 'dia') return histMovimientos.filter((m) => m.dia === dia);
  return histMovimientos;
}

function listarHistorial() {
  const lista = movimientosFiltrados();
  const ganadas = lista.filter((m) => m.monto > 0).reduce((a, m) => a + m.monto, 0);
  const gastadas = -lista.filter((m) => m.monto < 0).reduce((a, m) => a + m.monto, 0);

  // Etiquetas activas.
  document.querySelectorAll('.hist-barra .chip').forEach((c) => c.classList.toggle('on', c.dataset.t === histFiltro.tipo));
  $('#cal-texto').textContent = histFiltro.tipo === 'dia' ? nombreDia(histFiltro.dia).replace(/^\w/, (c) => c.toUpperCase()) : 'Todos los días';

  $('#hist-resumen').innerHTML = `
    <div class="stat"><b class="${ganadas ? 'ok' : ''}">${ganadas ? '+' : ''}${ganadas}</b><span>Ganadas</span></div>
    <div class="stat"><b class="${gastadas ? 'bad' : ''}">${gastadas ? '-' : ''}${gastadas}</b><span>Gastadas</span></div>
    <div class="stat"><b>${lista.length}</b><span>Movimientos</span></div>`;

  if (!lista.length) {
    $('#hist-lista').innerHTML = `<p class="mut">${histMovimientos.length ? 'No hay movimientos en esas fechas.' : 'Aún no hay movimientos.'}</p>`;
    return;
  }

  const grupos = new Map();
  for (const m of lista) grupos.set(m.dia, [...(grupos.get(m.dia) || []), m]);

  $('#hist-lista').innerHTML = [...grupos]
    .map(([dia, movs]) => {
      const neto = movs.reduce((a, m) => a + m.monto, 0);
      return `
      <section class="hist-dia">
        <h4>${esc(nombreDia(dia))} <span class="${neto >= 0 ? 'ok' : 'bad'}">${neto > 0 ? '+' : ''}${neto}</span></h4>
        <table>
          ${movs.map((m) => `<tr><td class="mut">${esc(m.hora)}</td><td>${esc(m.motivo)}</td><td class="${m.monto > 0 ? 'ok' : 'bad'}">${m.monto > 0 ? '+' : ''}${m.monto}</td></tr>`).join('')}
        </table>
      </section>`;
    })
    .join('');
}

function alternarCalendario(evento) {
  evento.stopPropagation();
  const caja = $('#cal');
  const abrir = caja.hidden;
  if (abrir) dibujarCalendario();
  caja.hidden = !abrir;
  $('#btn-cal').setAttribute('aria-expanded', String(abrir));
}

function cerrarCalendario() {
  const caja = $('#cal');
  if (caja && !caja.hidden) {
    caja.hidden = true;
    $('#btn-cal').setAttribute('aria-expanded', 'false');
  }
}
document.addEventListener('click', cerrarCalendario);
document.addEventListener('keydown', (e) => e.key === 'Escape' && cerrarCalendario());

function moverMes(delta) {
  const hoy = new Date();
  histMes = delta === 0 ? new Date(hoy.getFullYear(), hoy.getMonth(), 1) : new Date(histMes.getFullYear(), histMes.getMonth() + delta, 1);
  dibujarCalendario();
}

function irAMes() {
  histMes = new Date(+$('#cal-anio').value, +$('#cal-mes').value, 1);
  dibujarCalendario();
}

function dibujarCalendario() {
  const hoy = new Date();
  const hoyClave = claveDia(hoy);
  const mes = histMes.getMonth();
  const anio = histMes.getFullYear();

  const porDia = {};
  for (const m of histMovimientos) porDia[m.dia] = (porDia[m.dia] || 0) + 1;

  const primerDiaSemana = (new Date(anio, mes, 1).getDay() + 6) % 7; 
  const diasEnMes = new Date(anio, mes + 1, 0).getDate();
  const esMesActual = anio === hoy.getFullYear() && mes === hoy.getMonth();

  const celdas = [];
  for (let i = 0; i < primerDiaSemana; i++) celdas.push('<span></span>');
  for (let d = 1; d <= diasEnMes; d++) {
    const k = `${anio}-${dosDigitos(mes + 1)}-${dosDigitos(d)}`;
    const futuro = k > hoyClave;
    const n = porDia[k] || 0;
    const clases = ['dia', n ? 'con-datos' : '', k === hoyClave ? 'hoy' : '', histFiltro.dia === k ? 'sel' : ''].join(' ');
    celdas.push(
      `<button class="${clases}" ${futuro ? 'disabled' : ''} onclick="filtrarHistorial('dia','${k}')"
         aria-label="${d} de ${MESES[mes]}${n ? `, ${n} movimientos` : ''}" ${histFiltro.dia === k ? 'aria-pressed="true"' : ''}>${d}</button>`
    );
  }

  const anios = [];
  for (let a = hoy.getFullYear(); a >= hoy.getFullYear() - 5; a--) anios.push(a);

  $('#cal').innerHTML = `
    <div class="cal-cabeza">
      <button class="g" onclick="moverMes(-1)" aria-label="Mes anterior">‹</button>
      <div class="cal-selectores">
        <select id="cal-mes" onchange="irAMes()" aria-label="Mes">${MESES.map((m, i) => `<option value="${i}" ${i === mes ? 'selected' : ''}>${m}</option>`).join('')}</select>
        <select id="cal-anio" onchange="irAMes()" aria-label="Año">${anios.map((a) => `<option ${a === anio ? 'selected' : ''}>${a}</option>`).join('')}</select>
      </div>
      <button class="g" onclick="moverMes(1)" aria-label="Mes siguiente" ${esMesActual ? 'disabled' : ''}>›</button>
    </div>
    <div class="cal-grid" role="grid">
      ${DIAS_SEMANA.map((d) => `<b>${d}</b>`).join('')}
      ${celdas.join('')}
    </div>
    <div class="cal-pie">
      <small class="mut"><i class="punto"></i> días con movimientos</small>
      <span>
        <button class="g" onclick="moverMes(0)">Este mes</button>
        <button class="g" onclick="filtrarHistorial('todo')">Ver todo</button>
      </span>
    </div>`;
}
