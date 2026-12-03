// Resumen de pliegos: intenta en vivo desde la página de origen y, si falla, usa data/pliegos.json.
const FUENTE_HTML = 'https://prosecretaria-parlamentaria-hsn.github.io/hsn-sistema-legislativo/';

function extraerObjeto(html, nombre) {
  const i = html.search(new RegExp(nombre + '\\s*=\\s*\\{'));
  if (i < 0) return null;
  const ini = html.indexOf('{', i);
  let nivel = 0, enCadena = null, esc = false;
  for (let k = ini; k < html.length; k++) {
    const c = html[k];
    if (enCadena) {
      if (esc) esc = false; else if (c === '\\') esc = true; else if (c === enCadena) enCadena = null;
      continue;
    }
    if (c === '"' || c === "'") enCadena = c;
    else if (c === '{') nivel++;
    else if (c === '}' && --nivel === 0) return JSON.parse(html.slice(ini, k + 1));
  }
  return null;
}

export function resumir(datos) {
  const lista = datos.pliegos || [];
  const cuenta = (f) => lista.filter(f).length;
  const cat = (p) => String(p.categoria || '').toLowerCase();
  return {
    origen: 'vivo',
    generado_al: datos.generado_al,
    total: datos.total ?? lista.length,
    sancionados: cuenta((p) => cat(p) === 'sancionado'),
    con_od: cuenta((p) => /od|orden/.test(cat(p))),
    rechazados: cuenta((p) => /rechaz/.test(cat(p))),
    en_comision: cuenta((p) => cat(p) !== 'sancionado' && !/od|orden|rechaz/.test(cat(p))),
  };
}

export async function cargarPliegos(base) {
  const inst = await (await fetch(base + 'data/pliegos.json')).json();
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(FUENTE_HTML, { signal: ctl.signal, credentials: 'omit' });
    clearTimeout(t);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const datos = extraerObjeto(await r.text(), 'PLIEGOS_DATA');
    if (!datos || !Array.isArray(datos.pliegos) || !datos.generado_al) throw new Error('formato inesperado');
    return { ...resumir(datos), fuente_url: inst.fuente_url };
  } catch {
    return { ...inst, origen: 'instantanea' };
  }
}
