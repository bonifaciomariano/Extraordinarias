// Valida los JSON de data/ y los archivos publicados. Uso: node scripts/validar-datos.js
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const leer = (p) => JSON.parse(readFileSync(resolve(raiz, p), 'utf8'));
const errores = [];
const err = (m) => errores.push(m);

const temario = leer('data/temario.json');
const docs = leer('data/documentos.json');
const config = leer('data/config.json');
const pliegos = leer('data/pliegos_data.json');

const UBIC = ['diputados', 'senado', 'sin_ingresar', 'pliegos'];
const TIPOS = ['texto_media_sancion', 'orden_del_dia', 'dictamen', 'mensaje', 'decreto', 'tratado', 'otro'];
const fecha = /^\d{2}-\d{2}-\d{4}$/;
const ids = new Set(docs.map((d) => d.id));
if (ids.size !== docs.length) err('Hay ids repetidos en documentos.json');

for (const k of ['nombre_sitio', 'entidad', 'texto_pie', 'logo']) if (!(k in config)) err(`config.json: falta ${k}`);
for (const k of ['generado_al', 'total', 'pliegos']) if (!(k in pliegos)) err(`pliegos_data.json: falta ${k}`);
if (!Array.isArray(pliegos.pliegos) || !pliegos.pliegos.length) err('pliegos_data.json: sin pliegos');

const ns = new Set();
for (const a of temario) {
  const t = `asunto ${a.n}`;
  if (ns.has(a.n)) err(`${t}: número repetido`); ns.add(a.n);
  for (const k of ['titulo', 'expedientes', 'ubicacion', 'estado', 'documentos', 'verificado', 'actualizado'])
    if (!(k in a)) err(`${t}: falta ${k}`);
  if (!UBIC.includes(a.ubicacion)) err(`${t}: ubicacion inválida`);
  if (!fecha.test(a.actualizado || '')) err(`${t}: fecha 'actualizado' debe ser DD-MM-AAAA`);
  if (a.pasos && (a.etapa == null || a.etapa < 0 || a.etapa >= a.pasos.length)) err(`${t}: etapa fuera de rango`);
  for (const id of a.documentos || []) if (!ids.has(id)) err(`${t}: documento inexistente ${id}`);
}
for (const d of docs) {
  if (!TIPOS.includes(d.tipo)) err(`doc ${d.id}: tipo inválido`);
  if (d.fecha_documento && !fecha.test(d.fecha_documento)) err(`doc ${d.id}: fecha_documento inválida`);
  if (d.archivo) {
    const r = resolve(raiz, d.archivo);
    if (!existsSync(r)) err(`doc ${d.id}: no existe ${d.archivo}`);
    else if (statSync(r).size > 50 * 1024 * 1024) err(`doc ${d.id}: supera 50 MB`);
    if (!d.sha256 || !d.paginas) err(`doc ${d.id}: ejecutar node scripts/manifiesto.js`);
  } else if (d.estado !== 'pendiente de carga') err(`doc ${d.id}: sin archivo y sin estado 'pendiente de carga'`);
}
// Ningún archivo publicado > 50 MB y sin recursos externos en tiempo de ejecución.
function recorrer(dir, f) {
  for (const n of readdirSync(dir, { withFileTypes: true })) {
    if (['.git', 'node_modules', 'fuentes', 'tests'].includes(n.name)) continue;
    const p = join(dir, n.name);
    n.isDirectory() ? recorrer(p, f) : f(p);
  }
}
recorrer(raiz, (p) => {
  if (statSync(p).size > 50 * 1024 * 1024) err(`archivo > 50 MB: ${p}`);
  if (/\.(html|css|js|mjs)$/.test(p) && !p.includes('vendor')) {
    const s = readFileSync(p, 'utf8');
    if (/(src|href)=["']https?:\/\/(?!.*(drive\.google|senado\.gob|hcdn\.gob|github\.io))/.test(s) || /@import\s+url\(["']?https?:/.test(s))
      err(`recurso externo en ${p}`);
  }
});
if (errores.length) { console.error('Errores de validación:\n- ' + errores.join('\n- ')); process.exit(1); }
const pend = docs.filter((d) => !d.archivo).length;
console.log(`OK: ${temario.length} asuntos, ${docs.length} documentos (${pend} pendientes de carga).`);
