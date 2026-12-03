import { abrirVisor, cerrarVisor } from './visor.js';
import { cargarPliegos, resumir, montarPliegos, datosAl } from './pliegos.js';

const BASE = new URL('../', import.meta.url).href;
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const getJSON = async (p) => (await fetch(BASE + p, { cache: 'no-cache' })).json(); // revalida siempre: los datos nuevos se ven sin esperar la caché

const GRUPOS = {
  diputados: { nombre: 'En Diputados', color: '#1B5EA2' },
  senado: { nombre: 'En el Senado', color: '#2E75B6' },
  sin_ingresar: { nombre: 'Sin ingresar (a enviar por el Poder Ejecutivo Nacional)', color: '#B26A00' },
  pliegos: { nombre: 'Pliegos (Acuerdos)', color: '#7A8CA3' },
};
const FILTROS = [['todos', 'Todos'], ['diputados', 'Diputados'], ['senado', 'Senado'], ['sin_ingresar', 'A enviar por el PEN'], ['pliegos', 'Pliegos']];

let config, temario, docs, docsPorId, pliegos, pliegosDatos, vistaPj;
const est = { filtro: 'todos', texto: '', vista: 'cards', abiertas: new Set() };

/* ---------- Piezas ---------- */
const pill = (a) => (!a.verificado ? `<span class="pill pend">Por verificar</span>`
  : a.ubicacion === 'sin_ingresar' ? `<span class="pill pend">Sin ingresar</span>`
  : `<span class="pill ok">${esc(a.estado)}</span>`);

function stepper(a) {
  if (!a.pasos) return '';
  return `<div class="steps" aria-label="Etapas del trámite">${a.pasos.map((e, i) => {
    const c = i < a.etapa ? 'done' : i === a.etapa ? (a.od_actual ? 'done' : 'now') : '';
    return `<div class="step ${c}">${esc(e)}</div>`;
  }).join('')}</div>`;
}
const hitos = (a) => (a.hitos?.length ? `<ul class="hitos">${a.hitos.map((h) => `<li><b>${esc(h.rotulo)}</b>${esc(h.texto)}</li>`).join('')}</ul>` : '');
const votoCamara = (v, camara, org) => {
  if (!v) return '';
  const c = (n, l, k) => `<div class="${k}"><b>${n}</b>${l}</div>`;
  return `<div class="votacion"><div class="vot-tit"><b>Votación en ${camara}</b> · ${esc(v.tipo)} · ${esc(v.fecha)} · mayoría ${esc(v.mayoria.toLowerCase())} · <span class="vot-res">${esc(v.resultado)}</span></div>
    <div class="vot-nums">${c(v.afirmativos, 'afirmativos', 'si')}${c(v.negativos, 'negativos', 'no')}${c(v.abstenciones, 'abstenciones', 'ab')}${c(v.ausentes, 'ausentes', 'au')}</div>
    <span class="nota">${v.nota ? esc(v.nota) + ' ' : ''}<a href="${esc(v.fuente)}" target="_blank" rel="noopener">Acta oficial (${org}) ↗</a></span>
    ${v.particular?.length ? `<details class="vot-part"><summary>Votaciones en particular (${v.particular.length} actas)</summary>${v.particular.map((i) => `<a href="${esc(v.fuente.replace(/\d+$/, i))}" target="_blank" rel="noopener">${i}</a>`).join(' ')}</details>` : ''}</div>`;
};
const rutaDoc = (a, d) => `#/asunto/${a.n}/doc/${d.id}`;

function botonDoc(a, d) {
  if (!d.archivo) return `<span class="link-btn pendiente" title="Documento pendiente de carga">${esc(d.etiqueta)} · pendiente de carga</span>`;
  return `<a class="link-btn" href="${rutaDoc(a, d)}" aria-label="Abrir en el visor: ${esc(d.titulo)}">${esc(d.etiqueta)}</a>`;
}
function botonesDocs(a) {
  const ds = (a.documentos || []).map((id) => docsPorId[id]).filter(Boolean);
  const fichas = (a.fichas || []).map((f) => `<a class="link-btn" href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.texto)} ↗</a>`).join('');
  if (a.grupo_documentos) {
    return `<details class="grupo-docs"><summary>${esc(a.grupo_documentos)} (${ds.length})</summary><span class="docs">${ds.map((d) => botonDoc(a, d)).join('')}</span></details>`;
  }
  return ds.length || fichas ? `<span class="docs">${ds.map((d) => botonDoc(a, d)).join('')}${fichas}</span>` : '';
}
function pliegosBox() {
  if (!pliegos) return '<div class="obs">Cargando resumen de pliegos…</div>';
  const p = pliegos;
  return `<div class="obs"><b>Pliegos judiciales</b>
    <div class="pliegos-resumen" style="margin-top:8px"><div><b>${p.total}</b>total</div><div><b>${p.sancionados}</b>con acuerdo prestado</div><div><b>${p.en_comision}</b>en comisión</div><div><b>${p.con_od ?? 0}</b>con orden del día</div><div><b>${p.rechazados ?? 0}</b>rechazados</div></div>
    <span class="nota">Datos al ${esc(datosAl(pliegosDatos))}.</span></div>`;
}

function tarjeta(a, detalle = false) {
  const tit = detalle ? esc(a.titulo) : `<a href="#/asunto/${a.n}">${esc(a.titulo)}</a>`;
  const abierta = detalle || est.abiertas.has(a.n);
  return `<article class="card ${a.ubicacion === 'pliegos' ? 'pliegos' : ''} ${a.ubicacion === 'sin_ingresar' || !a.verificado ? 'pen-envio' : ''} ${abierta ? '' : 'colapsada'}" id="asunto-${a.n}">
    <div class="card-head"><div class="num">${a.n}</div><h3>${tit}</h3>${detalle ? '' : `<button type="button" class="card-toggle" data-n="${a.n}" aria-expanded="${abierta}" aria-controls="cuerpo-${a.n}" aria-label="${abierta ? 'Contraer' : 'Desplegar'} detalle del asunto ${a.n}"><span aria-hidden="true">▾</span></button>`}</div>
    ${detalle ? '' : `<div class="card-resumen">${pill(a)}</div>`}
    <div class="card-cuerpo" id="cuerpo-${a.n}"${abierta ? '' : ' hidden'}>
    <div class="tags">${a.mensaje ? `<span class="tag">${esc(a.mensaje)}</span>` : ''}
      ${a.expedientes.map((e) => `<span class="tag exp">${esc(e.numero)} (${esc(e.camara)})</span>`).join('')}
      ${!a.expedientes.length ? '<span class="tag exp">Sin expediente</span>' : ''}
      ${a.decreto === '1442' ? '<span class="tag exp">Decreto 1442/2026</span>' : ''}</div>
    ${stepper(a)}${hitos(a)}${votoCamara(a.votacion_diputados, 'Diputados', 'Diputados')}${votoCamara(a.votacion_senado, 'el Senado', 'Senado')}
    ${a.notas ? `<div class="obs ${a.verificado ? '' : 'ambar'}">${esc(a.notas)}</div>` : ''}
    ${a.ubicacion === 'pliegos' ? pliegosBox() : ''}
    <div class="card-foot">${detalle ? pill(a) : ''}${a.ubicacion === 'pliegos' ? `<a class="link-btn" href="#/pliegos">Ver pliegos →</a>` : botonesDocs(a)}</div>
    <div class="nota">Actualizado al ${esc(a.actualizado)}</div>
    </div>
  </article>`;
}

function filas(lista) {
  return lista.map((a) => `<tr><td><b>${a.n}</b></td><td><a href="#/asunto/${a.n}">${esc(a.titulo)}</a></td><td>${esc(a.mensaje || '—')}</td>
    <td>${a.expedientes.map((e) => esc(e.numero)).join('<br>') || '—'}</td><td>${esc(a.camara_actual)}</td><td>${pill(a)}</td>
    <td>${a.ubicacion === 'pliegos' ? `<a class="link-btn" href="#/pliegos">Ver pliegos →</a>` : botonesDocs(a)}</td></tr>`).join('');
}

/* ---------- Pantallas ---------- */
function kpisHtml() {
  const total = temario.length;
  const media = temario.filter((a) => /media sanción/i.test(a.estado));
  const rev = media.filter((a) => a.recorrido === 'rev').length;
  const sen = media.filter((a) => a.recorrido === 'sen').length;
  const od = temario.filter((a) => a.od_actual || a.dictamen_actual);
  const sin = temario.filter((a) => a.ubicacion === 'sin_ingresar').length;
  const k = [
    [total, 'Asuntos en el temario', `Decretos 1433/2026 y 1442/2026`],
    [media.length, 'Con media sanción', `${rev} en revisión en el Senado y ${sen} en revisión en Diputados`],
    [od.length, 'Con dictamen u Orden del Día', od.map((a) => a.palabra_clave || a.titulo).join('; ')],
    [sin, 'Sin ingresar', 'A enviar por el Poder Ejecutivo Nacional'],
  ];
  return k.map((x) => `<div class="kpi"><div class="n">${x[0]}</div><div class="l">${x[1]}</div><div class="d">${esc(x[2])}</div></div>`).join('');
}
function composicionHtml() {
  const c = {}; temario.forEach((a) => (c[a.ubicacion] = (c[a.ubicacion] || 0) + 1));
  const max = Math.max(...Object.values(c));
  const nv = temario.filter((a) => !a.verificado).map((a) => a.n);
  return Object.keys(GRUPOS).filter((g) => g !== 'pliegos').map((g) => {
    const n = c[g] || 0;
    return `<div class="row" title="${esc(GRUPOS[g].nombre)}: ${n}"><div class="lab">${esc(GRUPOS[g].nombre)}</div><div class="track"><div class="seg" style="width:${(n / max) * 100}%;background:${GRUPOS[g].color}"></div></div><div class="val">${n}</div></div>`;
  }).join('') + `<div class="nota" style="margin-top:8px">Ubicación según lo relevado al ${esc(config.estado_al)}. “En Diputados” incluye los asuntos de origen en esa cámara y los sancionados por el Senado. Los pliegos (asunto 11) no se cuentan acá: son una lista abierta de acuerdos en la Comisión de Acuerdos, no un único proyecto.${nv.length ? ` Ubicación por verificar en los asuntos ${nv.join(' y ')}.` : ''}</div>`;
}

function portada() {
  const d1433 = docsPorId['decreto-1433-26-mensaje-318'], d1442 = docsPorId['decreto-1442-pe-368-26'];
  $('#app').innerHTML = `
  <div class="hero"><div class="wrap"><div class="hero-box">
    <div class="etiqueta">Seguimiento legislativo</div>
    <h1>Sesiones Extraordinarias · Diciembre 2026</h1>
    <p class="sub">Temario de la convocatoria del Poder Ejecutivo Nacional al Honorable Congreso de la Nación: asuntos incluidos, expedientes, estado de trámite y documentos originales.</p>
    <div class="meta">Fuente: <a href="#/doc/${d1433.id}">Decreto 1433/2026</a> (27-11-2026; Boletín Oficial 30-11-2026; Mensaje 318/2026) y <a href="#/doc/${d1442.id}">Decreto 1442/2026</a> (03-12-2026, amplía el temario con los asuntos 12 y 13). Período de sesiones: ${esc(config.convocatoria.desde)} al ${esc(config.convocatoria.hasta)}.</div>
  </div></div></div>
  <main class="wrap" id="principal">
    <section aria-labelledby="h-res"><h2 id="h-res">Resumen</h2><div class="kpis">${kpisHtml()}</div></section>
    <section aria-labelledby="h-comp"><h2 id="h-comp">Composición del temario</h2><div class="grid2"><div class="panel"><div style="font-weight:600;margin-bottom:6px">Ubicación actual del trámite</div>${composicionHtml()}</div></div></section>
    <section aria-labelledby="h-tem"><h2 id="h-tem">Temario</h2>
      <div class="controls">
        <div class="filtros" role="group" aria-label="Filtrar por ubicación">${FILTROS.map((f) => `<button class="chip" data-f="${f[0]}" aria-pressed="${f[0] === est.filtro}">${f[1]}</button>`).join('')}</div>
        <input type="search" id="q" placeholder="Buscar por tema o expediente" aria-label="Buscar por tema o expediente" value="${esc(est.texto)}">
        <div class="spacer"></div>
        <button class="chip" id="exp-todas" aria-pressed="false">Expandir todas</button>
        <button class="chip" id="v-cards" aria-pressed="${est.vista === 'cards'}">Tarjetas</button>
        <button class="chip" id="v-tabla" aria-pressed="${est.vista === 'tabla'}">Tabla</button>
      </div>
      <div class="cards" id="cards"></div>
      <div class="tbl-wrap hidden" id="tabla-wrap"><table class="tbl"><thead><tr><th>N°</th><th>Asunto</th><th>Mensaje</th><th>Expediente</th><th>Cámara / ubicación</th><th>Estado</th><th>Documentos</th></tr></thead><tbody id="tbody"></tbody></table></div>
      <p class="nota" id="contador" style="margin-top:10px" aria-live="polite"></p>
    </section>
  </main>`;
  const pintar = () => {
    const l = temario.filter((a) => (est.filtro === 'todos' || a.ubicacion === est.filtro) &&
      (!est.texto || (a.titulo + ' ' + a.expedientes.map((e) => e.numero).join(' ') + ' ' + a.mensaje + ' ' + a.n).toLowerCase().includes(est.texto)));
    $('#cards').innerHTML = l.map((a) => tarjeta(a)).join('') || '<p class="nota">Sin resultados para el filtro aplicado.</p>';
    $('#tbody').innerHTML = filas(l);
    $('#contador').textContent = `Mostrando ${l.length} de ${temario.length} asuntos.`;
    $('#cards').classList.toggle('hidden', est.vista !== 'cards');
    $('#tabla-wrap').classList.toggle('hidden', est.vista !== 'tabla');
    const hay = l.length > 0 && l.every((a) => est.abiertas.has(a.n));
    $('#exp-todas').textContent = hay ? 'Contraer todas' : 'Expandir todas';
    $('#exp-todas').classList.toggle('hidden', est.vista !== 'cards');
    $('#v-cards').setAttribute('aria-pressed', est.vista === 'cards'); $('#v-tabla').setAttribute('aria-pressed', est.vista === 'tabla');
  };
  document.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { est.filtro = b.dataset.f; document.querySelectorAll('[data-f]').forEach((x) => x.setAttribute('aria-pressed', x === b)); pintar(); }));
  $('#q').addEventListener('input', (e) => { est.texto = e.target.value.toLowerCase().trim(); pintar(); });
  $('#cards').addEventListener('click', (e) => {
    const b = e.target.closest('.card-toggle'); if (!b) return;
    const n = Number(b.dataset.n), card = b.closest('.card'), abrir = !est.abiertas.has(n);
    abrir ? est.abiertas.add(n) : est.abiertas.delete(n);
    card.classList.toggle('colapsada', !abrir); card.querySelector('.card-cuerpo').hidden = !abrir;
    b.setAttribute('aria-expanded', abrir); b.setAttribute('aria-label', `${abrir ? 'Contraer' : 'Desplegar'} detalle del asunto ${n}`);
    const vis = [...document.querySelectorAll('#cards .card-toggle')].map((x) => Number(x.dataset.n));
    $('#exp-todas').textContent = vis.every((x) => est.abiertas.has(x)) ? 'Contraer todas' : 'Expandir todas';
  });
  $('#exp-todas').onclick = () => {
    const vis = [...document.querySelectorAll('#cards .card-toggle')].map((x) => Number(x.dataset.n));
    const todas = vis.length > 0 && vis.every((x) => est.abiertas.has(x));
    vis.forEach((x) => (todas ? est.abiertas.delete(x) : est.abiertas.add(x)));
    pintar();
  };
  $('#v-cards').onclick = () => { est.vista = 'cards'; pintar(); };
  $('#v-tabla').onclick = () => { est.vista = 'tabla'; pintar(); };
  pintar();
}

function detalle(a) {
  const ds = (a.documentos || []).map((id) => docsPorId[id]).filter(Boolean);
  const verPeso = !a.grupo_documentos; // el asunto del Acuerdo con EE.UU. no muestra el peso de los archivos
  const mb = (b) => (b / 1048576 < 0.1 ? '< 0,1' : (b / 1048576).toFixed(1).replace('.', ',')) + ' MB';
  $('#app').innerHTML = `<main class="wrap detalle" id="principal">
    <a class="volver" href="#/">← Volver al temario</a>
    <section><h1>Asunto ${a.n}</h1>${tarjeta(a, true)}</section>
    ${ds.length ? `<section><h2>Documentos</h2><div class="tbl-wrap"><table class="tbl tbl-docs"><thead><tr><th>Documento</th><th>Tipo</th><th>Fecha</th><th>Páginas</th>${verPeso ? '<th>Tamaño</th>' : ''}<th>Fuente</th></tr></thead><tbody>
      ${ds.map((d) => `<tr><td>${d.archivo ? `<a href="${rutaDoc(a, d)}">${esc(d.titulo)}</a>` : `${esc(d.titulo)} <span class="verif">Pendiente de carga</span>`}</td><td>${esc(d.tipo.replace(/_/g, ' '))}</td><td>${esc(d.fecha_documento || 'por verificar')}</td><td>${d.paginas ?? '—'}</td>${verPeso ? `<td>${d.bytes ? mb(d.bytes) : '—'}</td>` : ''}<td>${esc(d.fuente_nombre)}</td></tr>`).join('')}
    </tbody></table></div></section>` : ''}
  </main>`;
}

/* ---------- Ruteo ---------- */
function parsear() {
  const [ruta, q] = (location.hash.replace(/^#\/?/, '')).split('?');
  return { partes: ruta.split('/').filter(Boolean), p: Number(new URLSearchParams(q || '').get('p')) || 1 };
}
let ultimo = '';
async function rutear() {
  const { partes, p } = parsear();
  const [t, n, sub, id] = partes;
  if (t === 'pliegos') {
    cerrarVisor();
    if (ultimo !== 'pliegos') {
      ultimo = 'pliegos'; window.scrollTo(0, 0);
      document.title = `Pliegos judiciales · ${config.nombre_sitio}`;
      $('#app').innerHTML = '<main class="wrap detalle" id="principal"><div id="pj-raiz"><p class="nota">Cargando pliegos…</p></div></main>';
      vistaPj = null;
      if (!pliegosDatos) pliegosDatos = await cargarPliegos(BASE);
      if (ultimo !== 'pliegos') return;
      if (!pliegosDatos) { $('#pj-raiz').innerHTML = '<a class="volver" href="#/">← Volver al temario</a><p>No hay datos de pliegos disponibles por el momento.</p>'; return; }
      vistaPj = montarPliegos($('#pj-raiz'), pliegosDatos, { navegar: (slug) => { location.hash = slug ? `#/pliegos/${slug}` : '#/pliegos'; } });
    }
    if (vistaPj) n ? vistaPj.abrir(n) : vistaPj.cerrar();
    return;
  }
  const asunto = t === 'asunto' ? temario.find((a) => String(a.n) === n) : null;
  const base = t === 'asunto' && asunto ? `asunto/${asunto.n}` : '';
  if (t === 'asunto' && !asunto) { location.replace('#/'); return; }
  if (ultimo !== base) {
    ultimo = base;
    asunto ? detalle(asunto) : portada();
    document.title = (asunto ? `Asunto ${asunto.n} · ` : '') + config.nombre_sitio;
    if (!asunto) window.scrollTo(0, 0);
  }
  const idDoc = t === 'doc' ? n : sub === 'doc' ? id : null;
  if (idDoc) {
    const d = docsPorId[idDoc];
    if (!d) { location.replace('#/'); return; }
    if (t === 'doc' && !$('#app').innerHTML) portada();
    abrirVisor({ doc: d, pagina: p, base: BASE, volver: asunto ? `#/asunto/${asunto.n}` : '#/', toast });
  } else cerrarVisor();
}

function toast(m) { const e = $('#toast'); e.textContent = m; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (e.hidden = true), 2200); }

/* ---------- Inicio ---------- */
(async function () {
  [config, temario, docs] = await Promise.all([getJSON('data/config.json'), getJSON('data/temario.json'), getJSON('data/documentos.json')]);
  docsPorId = Object.fromEntries(docs.map((d) => [d.id, d]));
  document.title = config.nombre_sitio;
  $('#marca').innerHTML = (config.logo ? `<img src="${esc(config.logo)}" alt="">` : '') + esc(config.entidad || config.nombre_sitio);
  $('#etiqueta-der').textContent = config.etiqueta_encabezado;
  $('#pie-texto').textContent = [config.entidad, config.texto_pie].filter(Boolean).join(' · ');
  $('#pie-estado').textContent = `Estado al ${config.estado_al}`;
  window.addEventListener('hashchange', rutear);
  await rutear();
  cargarPliegos(BASE).then((d) => { if (!d) return; pliegosDatos = d; pliegos = resumir(d); if (parsear().partes[0] !== 'pliegos') ultimoRepintar(); });
})();

function ultimoRepintar() {
  const { partes } = parsear();
  const a = partes[0] === 'asunto' ? temario.find((x) => String(x.n) === partes[1]) : null;
  const y = window.scrollY;
  if (a) detalle(a); else portada();
  ultimo = a ? `asunto/${a.n}` : '';
  window.scrollTo(0, y);
}
