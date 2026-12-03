// Sección "Pliegos judiciales": datos de data/pliegos_data.json (lo mantiene al día .github/workflows/pliegos.yml)
// y vista con pestañas, filtros, estadísticas y línea de tiempo de cada pliego.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CATEGORIAS = [
  ['todos', 'Todos'], ['dar_cuenta', 'Para dar cuenta'], ['sin_audiencia', 'En comisión'],
  ['con_od', 'Con Orden del Día'], ['sancionado', 'Sancionado'], ['rechazado', 'Rechazado'], ['stats', 'Estadísticas'],
];
const PILL = {
  dar_cuenta: ['pj-pend', 'Para dar cuenta'], sin_audiencia: ['pj-com', 'En comisión'], con_od: ['pj-od', 'Con Orden del Día'],
  sancionado: ['pj-san', 'Sancionado'], rechazado: ['pj-rec', 'Rechazado'],
};
const RANGOS = ['Corte Suprema', 'Procurador/a General', 'Conjueces', 'Defensor/a', 'Fiscal', 'Camarista / Vocal de Cámara', 'Juez/a (primera instancia)', 'Sin rango (mensaje administrativo)'];
const FUEROS = ['Penal', 'Penal Económico', 'Casación Penal', 'Menores', 'Familia', 'Seguridad Social', 'Laboral', 'Contencioso Administrativo', 'Comercial', 'Civil', 'Ejecuciones Fiscales / Tributario', 'Otros'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export const slugDe = (exp) => String(exp).replace(/\//g, '-');
const fechaLarga = (iso) => { const p = String(iso || '').split('-'); return p.length === 3 ? `${+p[2]} de ${MESES[+p[1] - 1]} de ${p[0]}` : iso || ''; };

export async function cargarPliegos(base) {
  try {
    const r = await fetch(base + 'data/pliegos_data.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = await r.json();
    return Array.isArray(d.pliegos) ? d : null;
  } catch { return null; }
}

// Resumen para la tarjeta del asunto 11
export function resumir(d) {
  const l = d.pliegos, n = (c) => l.filter((p) => p.categoria === c).length;
  return { generado_al: d.generado_al, senado_generado: d.senado_generado, total: l.length, sancionados: n('sancionado'),
    en_comision: n('dar_cuenta') + n('sin_audiencia'), con_od: n('con_od'), rechazados: n('rechazado') };
}

export function datosAl(d) {
  const s = String(d.senado_generado || '').slice(0, 10);
  return s ? fechaLarga(s) : fechaLarga(d.generado_al);
}

/* ---------- Vista ---------- */
export function montarPliegos(cont, datos, { navegar }) {
  const L = datos.pliegos;
  const st = { cat: 'todos', prov: '', rango: '', fuero: '', q: '', prog: false };
  const cuentas = () => { const c = { todos: L.length, dar_cuenta: 0, sin_audiencia: 0, con_od: 0, sancionado: 0, rechazado: 0 }; L.forEach((p) => { if (c[p.categoria] != null) c[p.categoria]++; }); return c; };
  const presentes = (campo, orden) => orden.filter((v) => L.some((p) => p[campo] === v));
  const opts = (vals, vacio) => `<option value="">${vacio}</option>` + vals.map((v) => `<option>${esc(v)}</option>`).join('');

  cont.innerHTML = `
  <a class="volver" href="#/">← Volver al temario</a>
  <section><h1>Pliegos judiciales</h1>
    <p class="sub">${L.length} pliegos del Poder Judicial · datos al ${esc(datosAl(datos))}. Se actualizan solos dos veces por día con lo que informa el Senado.</p>
    <div class="pj-tabs" id="pj-tabs" role="tablist" aria-label="Categoría"></div>
    <div class="controls" id="pj-filtros">
      <input type="search" id="pj-q" placeholder="Buscar nombre, cargo, expediente u OD…" aria-label="Buscar">
      <select id="pj-prov" aria-label="Jurisdicción">${opts(datos.provincias || [], 'Todas las jurisdicciones')}</select>
      <select id="pj-rango" aria-label="Rango">${opts(presentes('rango', RANGOS), 'Todos los rangos')}</select>
      <select id="pj-fuero" aria-label="Fuero">${opts(presentes('fuero', FUEROS), 'Todos los fueros')}</select>
      <label class="pj-sw" id="pj-sw" hidden><input type="checkbox" id="pj-prog"> Solo con audiencia programada</label>
      <button type="button" class="chip" id="pj-limpiar">Limpiar filtros</button>
    </div>
    <p class="nota" id="pj-cuenta" aria-live="polite"></p>
    <div class="pj-grid" id="pj-grid"></div>
    <div id="pj-stats" hidden></div>
  </section>
  <div class="pj-overlay" id="pj-overlay" role="dialog" aria-modal="true" aria-labelledby="pj-m-tit" hidden>
    <div class="pj-modal"><button type="button" class="pj-x" id="pj-m-x" aria-label="Cerrar">×</button>
      <div class="pj-m-exp" id="pj-m-exp"></div><h2 id="pj-m-tit"></h2><p class="pj-m-cargo" id="pj-m-cargo"></p>
      <div class="pj-m-badge" id="pj-m-badge" hidden></div><ol class="pj-linea" id="pj-m-linea"></ol>
      <a class="link-btn" id="pj-m-link" target="_blank" rel="noopener">Ver ficha en el Senado ↗</a></div>
  </div>`;
  const $ = (s) => cont.querySelector(s);

  function tabs() {
    const c = cuentas();
    $('#pj-tabs').innerHTML = CATEGORIAS.map(([k, t]) =>
      `<button type="button" class="chip" role="tab" data-c="${k}" aria-pressed="${st.cat === k}">${t}${k === 'stats' ? '' : ` <span class="pj-n">${c[k]}</span>`}</button>`).join('');
    $('#pj-tabs').querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => {
      st.cat = b.dataset.c; if (st.cat !== 'sin_audiencia') { st.prog = false; $('#pj-prog').checked = false; }
      tabs(); vista();
    }));
  }
  function vista() {
    const stats = st.cat === 'stats';
    $('#pj-filtros').hidden = stats; $('#pj-cuenta').hidden = stats; $('#pj-grid').hidden = stats; $('#pj-stats').hidden = !stats;
    $('#pj-sw').hidden = !(st.cat === 'sin_audiencia');
    stats ? estadisticas() : grilla();
  }
  const odTexto = (p) => { const od = p.timeline?.orden_del_dia; return od ? `od ${od.numero} ${od.numero}/${od.anio}` : ''; };
  const coincide = (p) => (st.cat === 'todos' || p.categoria === st.cat) && (!st.prov || p.provincia === st.prov) && (!st.rango || p.rango === st.rango)
    && (!st.fuero || p.fuero === st.fuero) && (!st.prog || p.audiencia_programada)
    && (!st.q || `${p.candidato} ${p.cargo} ${p.expediente} ${p.provincia} ${odTexto(p)}`.toLowerCase().includes(st.q));
  const tuvoAudiencia = (p) => !!p.timeline?.audiencia && p.categoria !== 'sancionado' && p.categoria !== 'rechazado';

  function tarjeta(p) {
    const [cls, rotulo0] = PILL[p.categoria] || PILL.sin_audiencia;
    let rotulo = rotulo0; const od = p.timeline?.orden_del_dia;
    if (p.categoria === 'con_od' && od?.numero) rotulo = `OD ${od.numero}${od.anio ? '/' + String(od.anio).slice(-2) : ''}`;
    let ins = '';
    if (p.audiencia_programada) { const a = p.audiencia_programada; ins = `<span class="pj-aud">Audiencia ${esc(a.fecha)} · ${esc(a.hora)} h · Salón ${esc(a.salon)}</span>`; }
    else if (p.audiencia_sin_dictamen) ins = '<span class="pj-aud ya">Audiencia realizada, dictamen pendiente</span>';
    else if (tuvoAudiencia(p)) ins = `<span class="pj-aud ya">Ya tuvo audiencia · ${esc(p.timeline.audiencia)}</span>`;
    return `<button type="button" class="pj-card" data-e="${esc(p.expediente)}"><div class="pj-top"><span class="pj-exp">${esc(p.expediente)}</span><span class="pj-pill ${cls}">${esc(rotulo)}</span></div>
      <div class="pj-cand">${esc(p.candidato)}</div><div class="pj-cargo">${esc(p.cargo)}</div><div class="pj-prov">${esc(p.provincia)}</div>${ins}</button>`;
  }
  function grilla() {
    const l = L.filter(coincide);
    $('#pj-cuenta').textContent = l.length ? `${l.length} ${l.length === 1 ? 'pliego encontrado' : 'pliegos encontrados'}` : 'No hay pliegos que coincidan con estos filtros.';
    $('#pj-grid').innerHTML = l.map(tarjeta).join('');
    $('#pj-grid').querySelectorAll('.pj-card').forEach((c) => (c.onclick = () => navegar(slugDe(c.dataset.e))));
  }

  function estadisticas() {
    const c = cuentas(), total = c.todos || 1;
    const por = (campo) => { const m = {}; L.forEach((p) => (m[p[campo]] = (m[p[campo]] || 0) + 1)); return m; };
    const lista = (m, orden) => (orden ? orden.filter((v) => m[v]) : Object.keys(m).sort((a, b) => m[b] - m[a])).map((n) => ({ n, v: m[n] }));
    const dias = []; const dd = (a, b) => { const x = a.split('/'), y = b.split('/'); return Math.round((Date.UTC(+y[2], +y[1] - 1, +y[0]) - Date.UTC(+x[2], +x[1] - 1, +x[0])) / 864e5); };
    L.forEach((p) => { const t = p.timeline; if (t?.ingreso && t?.sancion) dias.push(dd(t.ingreso, t.sancion)); });
    const prom = dias.length ? Math.round(dias.reduce((a, b) => a + b, 0) / dias.length) : null;
    const kp = [[total, 'Total de pliegos judiciales'], [c.sancionado, `Sancionados (${Math.round((c.sancionado / total) * 100)}%)`], [c.dar_cuenta, 'Para dar cuenta en el recinto'],
      [c.con_od, 'Con Orden del Día emitido'], [c.sin_audiencia, 'En comisión'], [L.filter(tuvoAudiencia).length, 'En trámite, con audiencia pública realizada'],
      [c.rechazado, 'Rechazados'], [L.filter((p) => p.audiencia_programada).length, 'Con audiencia pública programada'], [Object.keys(por('provincia')).length, 'Jurisdicciones representadas']];
    if (prom != null) kp.push([`${prom} días`, 'Trámite promedio: ingreso → sanción']);
    const barras = (items) => { const mx = Math.max(1, ...items.map((i) => i.v)); return items.map((i) => `<div class="row"><div class="lab">${esc(i.n)}</div><div class="track"><div class="seg" style="width:${(i.v / mx) * 100}%;background:var(--azul)"></div></div><div class="val">${i.v}</div></div>`).join(''); };
    $('#pj-stats').innerHTML = `<div class="kpis pj-kpis">${kp.map(([n, l]) => `<div class="kpi"><div class="n">${n}</div><div class="l">${l}</div></div>`).join('')}</div>
      <h2 style="margin-top:22px">Por jurisdicción</h2><div class="panel">${barras(lista(por('provincia')))}</div>
      <h2 style="margin-top:22px">Por rango</h2><div class="panel">${barras(lista(por('rango'), RANGOS))}</div>
      <h2 style="margin-top:22px">Por fuero</h2><div class="panel">${barras(lista(por('fuero'), FUEROS))}</div>`;
  }

  function linea(p) {
    const t = p.timeline || {}, dc = t.dado_cuenta, od = t.orden_del_dia;
    let odv = 'Sin emitir';
    if (od) { odv = `N° ${od.numero}/${String(od.anio).slice(-2)}`; if (od.fecha_dictamen) odv += ` · (${od.fecha_dictamen.replace(/\/(\d{4})$/, (m, y) => '/' + y.slice(-2))})`; }
    const pasos = [
      ['Ingreso a la comisión', t.ingreso || 'Sin registrar', !!t.ingreso],
      ['Dado cuenta en el recinto', dc?.fecha || 'Pendiente', !!dc?.fecha],
      ['Audiencia pública', t.audiencia || 'Sin realizar', !!t.audiencia],
      ['Orden del Día', odv, !!od, od?.firmantes?.length ? `Firmantes del dictamen: ${od.firmantes.join(', ')}` : ''],
      [t.rechazo ? 'Rechazado por el Senado' : 'Sanción del Senado', t.rechazo || t.sancion || 'Pendiente', !!t.sancion, '', !!t.rechazo],
    ];
    let activo = false;
    return pasos.map(([l, v, hecho, extra, rech]) => {
      let c = rech ? 'rech' : hecho ? 'hecho' : ''; if (!hecho && !rech && !activo) { c = 'activo'; activo = true; }
      return `<li class="${c}"><div class="pj-l">${l}</div><div class="pj-v${hecho || rech ? '' : ' mute'}">${esc(v)}</div>${extra ? `<div class="nota">${esc(extra)}</div>` : ''}</li>`;
    }).join('');
  }
  let previo = null;
  const onKey = (e) => { if (e.key === 'Escape') navegar(''); };
  function abrir(slug) {
    const p = L.find((x) => slugDe(x.expediente) === slug);
    if (!p) { navegar(''); return; }
    if ($('#pj-overlay').hidden) previo = document.activeElement;
    $('#pj-m-exp').textContent = p.expediente; $('#pj-m-tit').textContent = p.candidato; $('#pj-m-cargo').textContent = `${p.cargo} — ${p.provincia}`;
    $('#pj-m-linea').innerHTML = linea(p); $('#pj-m-link').href = p.url;
    const b = $('#pj-m-badge');
    if (p.audiencia_programada) { const a = p.audiencia_programada; b.hidden = false; b.textContent = `Audiencia pública programada: ${a.fecha} · ${a.hora} h · Salón ${a.salon}`; } else b.hidden = true;
    $('#pj-overlay').hidden = false; $('#pj-m-x').focus(); document.addEventListener('keydown', onKey);
  }
  function cerrar() {
    if ($('#pj-overlay').hidden) return;
    $('#pj-overlay').hidden = true; document.removeEventListener('keydown', onKey); previo?.focus?.(); previo = null;
  }
  $('#pj-m-x').onclick = () => navegar('');
  $('#pj-overlay').onclick = (e) => { if (e.target.id === 'pj-overlay') navegar(''); };

  let t;
  $('#pj-q').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { st.q = e.target.value.trim().toLowerCase(); grilla(); }, 120); };
  $('#pj-prov').onchange = (e) => { st.prov = e.target.value; grilla(); };
  $('#pj-rango').onchange = (e) => { st.rango = e.target.value; grilla(); };
  $('#pj-fuero').onchange = (e) => { st.fuero = e.target.value; grilla(); };
  $('#pj-prog').onchange = (e) => { st.prog = e.target.checked; grilla(); };
  $('#pj-limpiar').onclick = () => { st.prov = st.rango = st.fuero = st.q = ''; st.prog = false; ['#pj-q', '#pj-prov', '#pj-rango', '#pj-fuero'].forEach((s) => ($(s).value = '')); $('#pj-prog').checked = false; grilla(); };

  tabs(); vista();
  return { abrir, cerrar };
}
