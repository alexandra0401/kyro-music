const METODOS_PAGO = [
  ['TARJETA', 'Tarjeta'],
  ['NEQUI', 'Nequi'],
  ['PSE', 'PSE'],
];

async function vistaRecarga() {
  const paquetes = await api('/paquetes');
  $('#v').innerHTML = `
    <div class="panel">
      <h3>RECARGAR MONEDAS</h3>
      <p class="mut">El pago lo procesa la pasarela (Tarjeta, Nequi, PSE o Bancolombia). Kyro Music no guarda datos de tu tarjeta.</p>
      <div class="grid">
        ${paquetes
          .map(
            (p) => `
          <div class="panel" style="background:var(--bg)">
            <div class="neon" style="font-size:1.6rem">${MONEDA} ${p.monedas}</div>
            <b>${dinero(p.precio)}</b>
            <div class="acts"><button onclick="iniciarCompra(${p.id})">Comprar</button></div>
          </div>`
          )
          .join('')}
      </div>
    </div>`;
}

async function iniciarCompra(paqueteId) {
  try {
    orden = await api('/pagos/checkout', { paqueteId });

    if (orden.urlPago) {
      mostrarAviso('Te llevamos a la pasarela de pago…');
      window.location.href = orden.urlPago;
      return;
    }
    bancos = await (await fetch('/sandbox-gateway/bancos')).json(); 
  } catch (e) {
    return mostrarAviso(e.message);
  }
  orden.paqueteId = paqueteId; 
  orden.metodo = 'TARJETA';    
  formularioPago();
}

const cambiarMetodo = (metodo) => {
  orden.metodo = metodo;
  formularioPago();
};

function formularioPago(mensajeError) {
  const metodo = orden.metodo;

  const campos = {
    TARJETA: `
      <label for="cn">Número de tarjeta</label>
      <input id="cn" inputmode="numeric" autocomplete="cc-number" placeholder="•••• •••• •••• ••••">
      <div style="display:flex;gap:.6rem">
        <div style="flex:1"><label for="ex">Vence</label><input id="ex" placeholder="MM/AA" autocomplete="cc-exp"></div>
        <div style="flex:1"><label for="cc">CVV</label><input id="cc" inputmode="numeric" autocomplete="cc-csc" placeholder="CVV"></div>
      </div>`,

    NEQUI: `
      <label for="nq">Celular registrado en Nequi</label>
      <input id="nq" inputmode="numeric" autocomplete="tel" placeholder="Celular de 10 dígitos">
      <p class="mut" style="font-size:.8rem">Recibirás la solicitud de pago en tu app Nequi.</p>`,

    PSE: `
      <label for="bk">Banco</label>
      <select id="bk">${bancos.map((b) => `<option value="${b.id}">${esc(b.nombre)}</option>`).join('')}</select>
      <label for="tp">Tipo de persona</label>
      <select id="tp"><option value="PN">Natural</option><option value="PJ">Jurídica</option></select>
      <label for="dc">Documento</label>
      <input id="dc" inputmode="numeric" autocomplete="off" placeholder="Número de documento">
      <p class="mut" style="font-size:.8rem">Serás llevado a tu banco para autorizar el pago.</p>`,
  }[metodo];

  abrirModal(`
    <h2>Pasarela de pago</h2>
    <p class="mut">${orden.monedas} monedas · ${dinero(orden.monto)}</p>
    <div class="acts" style="margin:.4rem 0 0" role="tablist">
      ${METODOS_PAGO.map(([id, texto]) => `<button class="${metodo === id ? '' : 'g'}" role="tab" aria-selected="${metodo === id}" onclick="cambiarMetodo('${id}')">${texto}</button>`).join('')}
    </div>
    ${mensajeError ? `<p class="bad" role="alert">${esc(mensajeError)}</p>` : ''}
    ${campos}
    <div class="acts">
      <button id="pay" onclick="pagar()">Pagar ${dinero(orden.monto)}</button>
      <button class="g" onclick="cancelarPago()">Cancelar</button>
    </div>`);
}

function cancelarPago() {
  if (orden) api(`/pagos/${orden.referencia}/cancelar`, {}).catch(() => {});
  cerrarModal();
}

const valorDe = (id) => ($('#' + id) || {}).value || '';

async function pagar() {
  const boton = $('#pay');
  const metodo = orden.metodo;
  const cuerpo = { ref: orden.referencia, metodo };

  if (metodo === 'TARJETA') cuerpo.card = { number: valorDe('cn'), exp: valorDe('ex'), cvv: valorDe('cc') };
  if (metodo === 'NEQUI') cuerpo.nequi = { celular: valorDe('nq') };
  if (metodo === 'PSE') cuerpo.pse = { banco: valorDe('bk'), tipoPersona: valorDe('tp'), documento: valorDe('dc') };

  boton.disabled = true;
  boton.textContent =
    metodo === 'NEQUI' ? 'Esperando tu app Nequi…' : metodo === 'PSE' ? 'Conectando con tu banco…' : 'Procesando…';

  try {
    const respuesta = await fetch(orden.pasarela, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    const resultado = await respuesta.json();

    if (resultado.status === 'APPROVED') {
      await refrescarUsuario(); 
      const nombreMetodo = metodo === 'TARJETA' ? 'tarjeta' : metodo === 'NEQUI' ? 'Nequi' : 'PSE';
      abrirModal(`
        <h2 class="ok">Pago aprobado</h2>
        <p>Se acreditaron ${orden.monedas} monedas (${nombreMetodo}). Referencia: ${esc(orden.referencia)}</p>
        <div class="acts"><button onclick="cerrarModal();irA('rocola')">Ir a escuchar</button></div>`);
      animarMonedas(orden.monedas);
    } else if (resultado.status === 'DECLINED') {
  
      await reintentarOrden(resultado.mensaje + '. No se cobró nada ni se acreditaron monedas. Puedes reintentar.', metodo);
    } else {
      formularioPago(resultado.mensaje); 
    }
  } catch (e) {
    formularioPago('No pudimos conectar con la pasarela. Intenta de nuevo.');
  }
}

async function reintentarOrden(mensaje, metodo) {
  try {
    const paqueteId = orden.paqueteId;
    orden = await api('/pagos/checkout', { paqueteId });
    orden.paqueteId = paqueteId;
    orden.metodo = metodo;
    formularioPago(mensaje);
  } catch (e) {
    mostrarAviso(e.message);
  }
}

async function seguirPago(referencia) {
  abrirModal('<h2>Confirmando tu pago…</h2><p class="mut">Esto toma solo unos segundos.</p>');
  for (let intento = 0; intento < 20; intento++) {
    try {
      const pago = await api('/pagos/' + referencia);
      if (pago.estado === 'APROBADO') {
        await refrescarUsuario();
        abrirModal(`
          <h2 class="ok">Pago aprobado</h2>
          <p>Tus monedas ya están en tu cuenta. Referencia: ${esc(referencia)}</p>
          <div class="acts"><button onclick="cerrarModal();irA('rocola')">Ir a escuchar</button></div>`);
        animarMonedas(pago.monedas || 0);
        return;
      }
      if (pago.estado !== 'PENDIENTE') {
        return abrirModal(`
          <h2 class="bad">Pago no completado</h2>
          <p>El pago fue ${pago.estado === 'CANCELADO' ? 'cancelado' : 'rechazado'}. No se cobró nada ni se acreditaron monedas.</p>
          <div class="acts"><button onclick="cerrarModal();irA('recarga')">Intentar de nuevo</button></div>`);
      }
    } catch (e) {
      break;
    }
    await new Promise((esperar) => setTimeout(esperar, 2000));
  }
  abrirModal(`
    <h2>Seguimos confirmando</h2>
    <p>Tu banco aún no confirma el pago. Si se aprobó, las monedas aparecerán solas en unos minutos. Referencia: ${esc(referencia)}</p>
    <div class="acts"><button onclick="cerrarModal()">Entendido</button></div>`);
}
