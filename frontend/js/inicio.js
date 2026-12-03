(async () => {
  const enlace = location.href;
  const reset = enlace.match(/#reset=([a-f0-9]{20,})/);
  const pago = enlace.match(/pago=(KYRO-[A-F0-9]{12})/);
  if (reset || pago) history.replaceState(null, '', location.pathname); 

  if (reset) {
    vistaAuth('in');
    return vistaReset(reset[1]);
  }

  await iniciarApp();
  if (pago && usuario) seguirPago(pago[1]);
})();
