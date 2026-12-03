// Servidor estático local con soporte de solicitudes Range (como GitHub Pages).
// Uso: node scripts/servir.js [puerto]   ->  http://localhost:8080/
// Para simular GitHub Pages: http://localhost:8080/Extraordinarias/ (prefijo opcional).
import { createServer } from 'node:http';
import { createReadStream, statSync, existsSync } from 'node:fs';
import { resolve, dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const puerto = Number(process.argv[2] || process.env.PORT || 8080);
const PREFIJO = '/Extraordinarias';
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.pdf': 'application/pdf', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.bcmap': 'application/octet-stream', '.pfb': 'application/octet-stream', '.ttf': 'font/ttf' };
const log = { bytes: 0, pedidos: [] };

createServer((req, res) => {
  let ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (ruta === '/__stats') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(log)); }
  if (ruta === '/__reset') { log.bytes = 0; log.pedidos = []; res.writeHead(200); return res.end('ok'); }
  if (ruta.startsWith(PREFIJO)) ruta = ruta.slice(PREFIJO.length) || '/';
  if (ruta.endsWith('/')) ruta += 'index.html';
  const archivo = normalize(join(raiz, ruta));
  if (!archivo.startsWith(raiz) || /[\\/](fuentes|\.git|node_modules)[\\/]/.test(archivo) || !existsSync(archivo) || !statSync(archivo).isFile()) {
    res.writeHead(404); return res.end('No encontrado');
  }
  const { size } = statSync(archivo);
  const cabeceras = { 'content-type': tipos[extname(archivo)] || 'application/octet-stream', 'accept-ranges': 'bytes', 'access-control-allow-origin': '*' };
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  let ini = 0, fin = size - 1, estado = 200;
  if (m) {
    ini = m[1] === '' ? size - Number(m[2]) : Number(m[1]);
    fin = m[1] !== '' && m[2] !== '' ? Math.min(Number(m[2]), size - 1) : size - 1;
    estado = 206; cabeceras['content-range'] = `bytes ${ini}-${fin}/${size}`;
  }
  cabeceras['content-length'] = fin - ini + 1;
  const esPdf = archivo.endsWith('.pdf'); const pedido = { ruta, ini, fin, enviados: 0 }; if (esPdf) log.pedidos.push(pedido);
  res.writeHead(estado, cabeceras);
  if (req.method === 'HEAD') return res.end();
  const flujo = createReadStream(archivo, { start: ini, end: fin });
  res.on('close', () => flujo.destroy());
  if (!esPdf) return void flujo.pipe(res);
  // PDF: se envía de a trozos y limitado a ~10 MB/s (THROTTLE=0 lo desactiva) para medir lo realmente transferido.
  const limite = Number(process.env.THROTTLE ?? 10e6);
  (async () => {
    try {
      for await (const c of flujo) {
        if (res.destroyed) break;
        log.bytes += c.length; pedido.enviados += c.length;
        if (!res.write(c)) await new Promise((r) => res.once('drain', r).once('close', r));
        if (limite) await new Promise((r) => setTimeout(r, (c.length / limite) * 1000));
      }
    } catch { /* cliente cerró */ }
    res.end();
  })();
}).listen(puerto, () => console.log(`Sitio en http://localhost:${puerto}/`));
