let resultadosJamendo = []; 

const ESTILOS_JAMENDO = [
  ['rock', 'Rock', 'Rock'],
  ['pop', 'Pop', 'Pop'],
  ['electronic', 'Electrónica', 'Electrónica'],
  ['rap', 'Rap', 'Rap'],
  ['hiphop', 'Hip Hop', 'Hip Hop'],
  ['jazz', 'Jazz', 'Jazz'],
  ['reggae', 'Reggae', 'Reggae'],
  ['classical', 'Clásica', 'Clásica'],
  ['blues', 'Blues', 'Blues'],
  ['latin', 'Latina', 'Latina'],
];

const htmlJamendo = () => `
  <h3>IMPORTAR DE JAMENDO</h3>
  <p class="mut" style="font-size:.85rem">Música de artistas independientes. Su API es gratis solo para uso <b>no comercial</b>:
  para publicar con cobros reales hace falta la licencia de Jamendo (ver MUSICA-API.md).</p>
  <label for="je">Estilo</label>
  <select id="je"><option value="">Cualquiera</option>${ESTILOS_JAMENDO.map(([etiqueta, texto]) => `<option value="${etiqueta}">${texto}</option>`).join('')}</select>
  <label for="jq">Texto (canción, artista o álbum) — opcional si eliges un estilo</label>
  <input id="jq" placeholder="Ej: lofi, nombre de un artista" onkeydown="if(event.key==='Enter')buscarJamendo()">
  <div class="acts"><button onclick="buscarJamendo()">Buscar en Jamendo</button></div>
  <div id="jres"></div>`;

const generoDelEstilo = (estilo) => (ESTILOS_JAMENDO.find((e) => e[0] === estilo) || [])[2];

async function buscarJamendo() {
  const texto = $('#jq').value.trim();
  const estilo = $('#je').value;
  const zona = $('#jres');
  if (!texto && !estilo) return mostrarAviso('Elige un estilo o escribe qué quieres buscar.');
  zona.innerHTML = '<p class="mut">Buscando…</p>';
  try {
    resultadosJamendo = await api('/jamendo/buscar?q=' + encodeURIComponent(texto) + '&tags=' + encodeURIComponent(estilo));
    if (!resultadosJamendo.length) {
      zona.innerHTML = '<p class="mut">Jamendo no encontró canciones para esa búsqueda.</p>';
      return;
    }
    zona.innerHTML = `
      ${resultadosJamendo
        .map(
          (c, i) => `
        <label class="row" style="margin:0;cursor:pointer">
          <input type="checkbox" style="width:auto" id="jc${i}" ${c.yaImportada ? 'disabled' : ''}>
          <div class="t"><b>${esc(c.titulo)}</b><br>
            <small>${esc(c.artista)} · ${esc(c.album)} · ${Math.round(c.duracion / 60)} min ${c.yaImportada ? '· <span class="fila-ok">ya importada</span>' : ''}</small></div>
        </label>`
        )
        .join('')}
      <label for="jg">Guardar en el género</label>
      <select id="jg">${catalogo.generos.map((g) => `<option value="${g.id}" ${g.nombre === generoDelEstilo(estilo) ? 'selected' : ''}>${esc(g.nombre)}</option>`).join('')}</select>
      <div class="acts"><button onclick="importarJamendo()">Importar las marcadas</button></div>`;
  } catch (e) {
    zona.innerHTML = `<p class="fila-mal" role="alert">${esc(e.message)}</p>`;
  }
}

async function importarJamendo() {
  const ids = resultadosJamendo.filter((c, i) => $('#jc' + i) && $('#jc' + i).checked).map((c) => c.idExterno);
  if (!ids.length) return mostrarAviso('Marca al menos una canción.');
  try {
    const r = await api('/jamendo/importar', { ids, generoId: Number($('#jg').value) });
    catalogo = await api('/catalogo'); 
    mostrarAviso(`Importadas: ${r.importadas}. Omitidas (ya estaban): ${r.omitidas}.`);
    vistaPanel();
  } catch (e) {
    mostrarAviso(e.message);
  }
}
