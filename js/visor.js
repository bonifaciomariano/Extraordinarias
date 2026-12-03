// Visor de PDF propio (pdf.js autoalojado). Muestra el PDF original; la capa de texto es invisible y solo sirve para seleccionar y buscar.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let pdfjs = null;
let S = null; // estado del documento abierto
let previo = null;

async function cargarPdfjs(base) {
  if (pdfjs) return pdfjs;
  pdfjs = await import(base + 'vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = base + 'vendor/pdf.worker.min.mjs';
  return pdfjs;
}
const mb = (b) => (b / 1048576 < 0.1 ? 'menos de 0,1 MB' : (b / 1048576).toFixed(1).replace('.', ',') + ' MB');

export function cerrarVisor() {
  const v = document.getElementById('visor');
  if (v.hidden) return;
  if (S) { S.cancelado = true; S.tarea?.cancel?.(); S.pdf?.destroy?.(); document.removeEventListener('keydown', S.teclas, true); }
  S = null; v.hidden = true; v.innerHTML = '';
  document.body.classList.remove('visor-abierto');
  previo?.focus?.(); previo = null;
}

export async function abrirVisor({ doc, pagina, base, volver, toast }) {
  const v = document.getElementById('visor');
  if (S && S.doc.id === doc.id) { irA(pagina, false); return; }
  cerrarVisor();
  previo = document.activeElement;
  document.body.classList.add('visor-abierto');
  v.hidden = false;
  const copia = doc.copia === 'identica'
    ? '<span class="aviso ok">Documento original sin modificaciones de contenido</span>'
    : `<span class="aviso ambar">Copia ${doc.copia === 'dividida' ? 'dividida' : 'comprimida'}; el original figura en la fuente indicada</span>`;
  v.innerHTML = `
  <div class="v-top">
    <div class="v-titulo"><h2 id="v-titulo">${esc(doc.titulo)}</h2><button type="button" id="v-cerrar" class="primario" style="font-family:inherit;padding:5px 12px;border-radius:5px;border:1px solid var(--azul);background:var(--azul);color:#fff;cursor:pointer">Cerrar (Esc)</button></div>
    <div class="v-meta"><span>${esc(doc.tipo.replace(/_/g, ' '))}</span><span>${doc.fecha_documento ? esc(doc.fecha_documento) : 'fecha por verificar'}</span><span>${doc.paginas} págs.</span><span>${mb(doc.bytes)}</span><span>Fuente: ${esc(doc.fuente_nombre)}</span>
      ${doc.fuente_url ? `<a href="${esc(doc.fuente_url)}" target="_blank" rel="noopener">Fuente oficial ↗</a>` : ''}${copia}
      ${doc.tiene_capa_de_texto ? '' : '<span class="aviso ambar">Este documento no permite búsqueda de texto</span>'}</div>
    <div class="v-bar" role="toolbar" aria-label="Herramientas del visor">
      <button type="button" id="v-min" aria-pressed="false" title="Miniaturas">Miniaturas</button><span class="sep"></span>
      <button type="button" id="v-ant" aria-label="Página anterior">◀</button>
      <label class="sr-only" for="v-num">Número de página</label><input type="number" id="v-num" min="1" max="${doc.paginas}" value="1"> <span>de ${doc.paginas}</span>
      <button type="button" id="v-sig" aria-label="Página siguiente">▶</button><span class="sep"></span>
      <button type="button" id="v-zmenos" aria-label="Reducir zoom">−</button>
      <label class="sr-only" for="v-zoom">Zoom</label><select id="v-zoom"><option value="ancho">Ajustar al ancho</option><option value="pagina">Ajustar a la página</option><option value="0.5">50%</option><option value="0.75">75%</option><option value="1">100%</option><option value="1.25">125%</option><option value="1.5">150%</option><option value="2">200%</option><option value="3">300%</option></select>
      <button type="button" id="v-zmas" aria-label="Aumentar zoom">+</button>
      <button type="button" id="v-rot" aria-label="Rotar">⟳ Rotar</button><span class="sep"></span>
      <button type="button" id="v-buscar" aria-pressed="false" ${doc.tiene_capa_de_texto ? '' : 'disabled title="Sin capa de texto"'}>Buscar</button><span class="sep"></span>
      <a class="primario" id="v-desc" href="${base + doc.archivo}" download style="font-size:12.5px;padding:5px 10px;border-radius:5px;text-decoration:none;min-height:30px;display:inline-flex;align-items:center">Descargar original</a>
      <button type="button" id="v-enlace">Copiar enlace a esta página</button>
    </div>
  </div>
  <div class="v-cuerpo">
    <nav class="v-miniaturas" id="v-minis" aria-label="Miniaturas de páginas" hidden></nav>
    <div class="v-lienzo" id="v-lienzo" tabindex="0" aria-label="Página del documento"><div class="v-estado" id="v-estado">Abriendo documento…</div></div>
    <aside class="v-busqueda" id="v-busq" aria-label="Búsqueda en el documento" hidden>
      <form id="v-bform"><label class="sr-only" for="v-bq">Texto a buscar</label><input type="search" id="v-bq" placeholder="Buscar en el documento" style="width:100%"><button type="submit" style="margin-top:6px;font-family:inherit;padding:5px 10px">Buscar</button></form>
      <p class="nota" id="v-best"></p><ul id="v-bres"></ul>
    </aside>
  </div>`;

  S = { doc, base, volver, toast, pag: 1, rot: 0, zoom: 'ancho', escala: 1, cancelado: false, tarea: null, vpPag1: null, resultados: [], q: '' };
  const $ = (s) => v.querySelector(s);
  S.$ = $;
  $('#v-cerrar').onclick = () => salir();
  $('#v-ant').onclick = () => irA(S.pag - 1);
  $('#v-sig').onclick = () => irA(S.pag + 1);
  $('#v-num').onchange = (e) => irA(Number(e.target.value));
  $('#v-zoom').onchange = (e) => { S.zoom = e.target.value; dibujar(); };
  $('#v-zmas').onclick = () => zoomPaso(1);
  $('#v-zmenos').onclick = () => zoomPaso(-1);
  $('#v-rot').onclick = () => { S.rot = (S.rot + 90) % 360; dibujar(); };
  $('#v-min').onclick = () => alternarMinis();
  $('#v-buscar').onclick = () => { const b = $('#v-busq'); b.hidden = !b.hidden; $('#v-buscar').setAttribute('aria-pressed', !b.hidden); if (!b.hidden) $('#v-bq').focus(); };
  $('#v-bform').onsubmit = (e) => { e.preventDefault(); buscar($('#v-bq').value.trim()); };
  $('#v-enlace').onclick = async () => {
    const u = location.href.split('?')[0] + '?p=' + S.pag;
    try { await navigator.clipboard.writeText(u); toast('Enlace copiado'); } catch { prompt('Copiá este enlace:', u); }
  };
  S.teclas = (e) => {
    if (!S) return;
    const enCampo = /INPUT|SELECT|TEXTAREA/.test(e.target.tagName);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); salir(); return; }
    if (enCampo) return;
    if (['ArrowRight', 'PageDown'].includes(e.key)) { e.preventDefault(); irA(S.pag + 1); }
    else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); irA(S.pag - 1); }
    else if (e.key === 'Home') { e.preventDefault(); irA(1); }
    else if (e.key === 'End') { e.preventDefault(); irA(S.doc.paginas); }
    else if (e.key === '+' || e.key === '=') zoomPaso(1);
    else if (e.key === '-') zoomPaso(-1);
    else if (e.key === 'Tab') { // mantener el foco dentro del visor
      const f = [...v.querySelectorAll('button:not(:disabled),input,select,a[href],[tabindex="0"]')].filter((x) => !x.closest('[hidden]'));
      if (!f.length) return;
      const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    }
  };
  document.addEventListener('keydown', S.teclas, true);
  new ResizeObserver(() => { if (S && ['ancho', 'pagina'].includes(S.zoom)) dibujar(); }).observe($('#v-lienzo'));
  $('#v-cerrar').focus();

  try {
    const lib = await cargarPdfjs(base);
    if (S?.doc !== doc) return;
    const tarea = lib.getDocument({
      url: base + doc.archivo,
      rangeChunkSize: 524288, disableAutoFetch: true, disableStream: true,
      cMapUrl: base + 'vendor/cmaps/', cMapPacked: true, standardFontDataUrl: base + 'vendor/standard_fonts/',
    });
    const pdf = await tarea.promise;
    if (S?.doc !== doc) { pdf.destroy(); return; }
    S.pdf = pdf; S.lib = lib;
    S.vpPag1 = (await pdf.getPage(1)).getViewport({ scale: 1 });
    S.pag = Math.min(Math.max(1, pagina), pdf.numPages);
    await dibujar();
  } catch (err) {
    if (S?.doc !== doc) return;
    $('#v-lienzo').innerHTML = `<div class="v-error"><b>No se pudo abrir el documento.</b><br>${esc(err.message || err)}<br><a href="${base + doc.archivo}" download>Descargar el archivo original</a></div>`;
  }
}

function salir() { const d = S?.volver || '#/'; cerrarVisor(); location.hash = d; }

function irA(n, sync = true) {
  if (!S?.pdf) { if (S) S.pag = n; return; }
  n = Math.min(Math.max(1, Math.round(n) || 1), S.pdf.numPages);
  S.pag = n; dibujar(); if (sync) { /* nada */ }
}

function zoomPaso(d) {
  const niveles = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
  const act = S.escala;
  const sig = d > 0 ? niveles.find((x) => x > act + 0.01) : [...niveles].reverse().find((x) => x < act - 0.01);
  if (!sig) return;
  S.zoom = String(sig);
  const sel = S.$('#v-zoom'); sel.value = niveles.includes(sig) ? String(sig) : sel.value;
  dibujar();
}

function actualizarHash() {
  const base = location.hash.split('?')[0];
  history.replaceState(null, '', base + '?p=' + S.pag);
}

async function dibujar() {
  if (!S?.pdf) return;
  const mi = ++S.ticket || (S.ticket = 1);
  const { pdf, $ } = S;
  S.tarea?.cancel?.();
  const pagina = await pdf.getPage(S.pag);
  if (!S || mi !== S.ticket) return;
  const lienzo = $('#v-lienzo');
  const vp1 = pagina.getViewport({ scale: 1, rotation: (pagina.rotate + S.rot) % 360 });
  const dispW = lienzo.clientWidth - 36, dispH = lienzo.clientHeight - 36;
  let escala = Number(S.zoom);
  if (S.zoom === 'ancho') escala = dispW / vp1.width;
  else if (S.zoom === 'pagina') escala = Math.min(dispW / vp1.width, dispH / vp1.height);
  escala = Math.max(0.1, Math.min(escala, 6)); S.escala = escala;
  const vp = pagina.getViewport({ scale: escala, rotation: (pagina.rotate + S.rot) % 360 });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const cont = document.createElement('div');
  cont.className = 'v-pagina'; cont.style.width = vp.width + 'px'; cont.style.height = vp.height + 'px';
  const cv = document.createElement('canvas');
  cv.width = Math.floor(vp.width * dpr); cv.height = Math.floor(vp.height * dpr);
  cv.style.width = vp.width + 'px'; cv.style.height = vp.height + 'px';
  cont.append(cv);
  const tl = document.createElement('div'); tl.className = 'textLayer'; cont.append(tl);
  lienzo.replaceChildren(cont);
  lienzo.scrollTop = 0;

  $('#v-num').value = S.pag;
  $('#v-ant').disabled = S.pag <= 1; $('#v-sig').disabled = S.pag >= pdf.numPages;
  if (S.zoom !== 'ancho' && S.zoom !== 'pagina') { const o = [...$('#v-zoom').options].find((x) => Math.abs(Number(x.value) - escala) < 0.01); if (o) $('#v-zoom').value = o.value; }
  actualizarHash(); marcarMini();

  const tarea = pagina.render({ canvasContext: cv.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null });
  S.tarea = tarea;
  try { await tarea.promise; } catch (e) { if (e?.name === 'RenderingCancelledException') return; throw e; }
  if (!S || mi !== S.ticket) return;
  if (S.doc.tiene_capa_de_texto) {
    try {
      const texto = await pagina.getTextContent();
      if (!S || mi !== S.ticket) return;
      tl.style.setProperty('--scale-factor', vp.scale); tl.style.setProperty('--total-scale-factor', vp.scale);
      const capa = new S.lib.TextLayer({ textContentSource: texto, container: tl, viewport: vp });
      await capa.render();
      resaltar(tl);
    } catch { /* la imagen sigue siendo legible */ }
  }
}

/* ----- Miniaturas ----- */
function alternarMinis() {
  const nav = S.$('#v-minis'), b = S.$('#v-min');
  nav.hidden = !nav.hidden; b.setAttribute('aria-pressed', !nav.hidden);
  if (nav.hidden || nav.childElementCount) { marcarMini(); return; }
  const ancho = 100, alto = Math.round(ancho * (S.vpPag1.height / S.vpPag1.width));
  const io = new IntersectionObserver((es) => es.forEach(async (e) => {
    if (!e.isIntersecting) return;
    const btn = e.target; io.unobserve(btn);
    const n = Number(btn.dataset.n);
    try {
      const p = await S.pdf.getPage(n); const vp0 = p.getViewport({ scale: 1 }); const sc = ancho / vp0.width; const vp = p.getViewport({ scale: sc });
      const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
      await p.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
      btn.querySelector('.ph')?.replaceWith(cv);
    } catch { /* ignorar */ }
  }), { root: nav, rootMargin: '200px' });
  for (let n = 1; n <= S.pdf.numPages; n++) {
    const b2 = document.createElement('button'); b2.type = 'button'; b2.className = 'mini'; b2.dataset.n = n;
    b2.setAttribute('aria-label', 'Ir a la página ' + n);
    b2.innerHTML = `<div class="ph" style="width:${ancho}px;height:${alto}px"></div>${n}`;
    b2.onclick = () => irA(n); nav.append(b2); io.observe(b2);
  }
  marcarMini();
}
function marcarMini() {
  const nav = S?.$('#v-minis'); if (!nav || nav.hidden) return;
  nav.querySelectorAll('.mini').forEach((m) => m.removeAttribute('aria-current'));
  const a = nav.querySelector(`.mini[data-n="${S.pag}"]`);
  if (a) { a.setAttribute('aria-current', 'true'); a.scrollIntoView({ block: 'nearest' }); }
}

/* ----- Búsqueda ----- */
async function buscar(q) {
  if (!q) return;
  const mi = (S.busq = (S.busq || 0) + 1);
  S.q = q.toLowerCase(); S.resultados = [];
  const est = S.$('#v-best'), ul = S.$('#v-bres'); ul.innerHTML = '';
  const grande = S.pdf.numPages > 200;
  for (let n = 1; n <= S.pdf.numPages; n++) {
    if (!S || mi !== S.busq) return;
    est.textContent = `Buscando… página ${n} de ${S.pdf.numPages}${grande ? ' (documento extenso: puede tardar y descargar el archivo)' : ''}`;
    const t = await (await S.pdf.getPage(n)).getTextContent();
    const txt = t.items.map((i) => i.str).join(' ');
    if (!S || mi !== S.busq) return;
    const k = txt.toLowerCase().indexOf(S.q);
    if (k >= 0) {
      S.resultados.push(n);
      const li = document.createElement('li');
      const ini = Math.max(0, k - 30), frag = txt.slice(ini, k + q.length + 40);
      li.innerHTML = `<button type="button">Pág. ${n}: …${esc(frag.slice(0, k - ini))}<mark>${esc(frag.slice(k - ini, k - ini + q.length))}</mark>${esc(frag.slice(k - ini + q.length))}…</button>`;
      li.firstChild.onclick = () => irA(n); ul.append(li);
      if (S.resultados.length >= 300) break;
    }
  }
  est.textContent = S.resultados.length ? `${S.resultados.length} página(s) con coincidencias.` : 'Sin coincidencias.';
  if (S.resultados.length) irA(S.resultados[0]);
}
function resaltar(tl) {
  if (!S || !S.q) return;
  tl.querySelectorAll('span:not(.markedContent)').forEach((s) => { if (s.textContent.toLowerCase().includes(S.q)) s.classList.add('coincidencia'); });
}
