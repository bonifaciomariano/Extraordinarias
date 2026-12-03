// Recalcula en data/documentos.json: paginas, bytes, sha256 y tipo de copia
// de cada PDF publicado. Uso: node scripts/manifiesto.js
// Requiere qpdf en el PATH (o instalado en C:\Program Files\qpdf*).
import { readFileSync, writeFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rutaDocs = resolve(raiz, 'data/documentos.json');

function buscarQpdf() {
  try { execFileSync('qpdf', ['--version'], { stdio: 'ignore' }); return 'qpdf'; } catch {}
  const base = 'C:\\Program Files';
  if (existsSync(base)) {
    for (const d of readdirSync(base).filter((n) => n.toLowerCase().startsWith('qpdf'))) {
      const p = `${base}\\${d}\\bin\\qpdf.exe`;
      if (existsSync(p)) return p;
    }
  }
  throw new Error('No se encontró qpdf');
}
const qpdf = buscarQpdf();
const sha = (ruta) => createHash('sha256').update(readFileSync(ruta)).digest('hex');

const docs = JSON.parse(readFileSync(rutaDocs, 'utf8'));
for (const d of docs) {
  if (!d.archivo) { d.paginas = d.bytes = d.sha256 = null; d.copia = null; continue; }
  const ruta = resolve(raiz, d.archivo);
  if (!existsSync(ruta)) throw new Error(`Falta el archivo ${d.archivo} (documento ${d.id})`);
  d.bytes = statSync(ruta).size;
  d.sha256 = sha(ruta);
  d.paginas = Number(execFileSync(qpdf, ['--show-npages', ruta]).toString().trim());
  if (d.origen) {
    const ro = resolve(raiz, d.origen.archivo);
    d.origen.sha256 = existsSync(ro) ? sha(ro) : null;
    d.copia = d.origen.sha256 && d.origen.sha256 === d.sha256 ? 'identica' : d.origen.rango ? 'dividida' : 'comprimida';
  } else d.copia = 'identica';
}
writeFileSync(rutaDocs, JSON.stringify(docs, null, 2) + '\n');
console.log(`Manifiesto actualizado: ${docs.filter((d) => d.archivo).length} PDF, ${docs.filter((d) => !d.archivo).length} pendientes.`);
