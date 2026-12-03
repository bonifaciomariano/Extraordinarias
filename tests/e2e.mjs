// Prueba de extremo a extremo con Playwright. Uso: npm test (levanta su propio servidor).
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const PUERTO = 8123, URL = `http://localhost:${PUERTO}/Extraordinarias/`;
const srv = spawn(process.execPath, ['scripts/servir.js', String(PUERTO)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
mkdirSync('tests/salida', { recursive: true });
let fallos = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + m); if (!c) fallos++; };
const stats = async () => (await fetch(`http://localhost:${PUERTO}/__stats`)).json();
const reset = () => fetch(`http://localhost:${PUERTO}/__reset`);

const nav = await chromium.launch();
const pag = await (await nav.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
const errores = [];
pag.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
pag.on('pageerror', (e) => errores.push(String(e)));
// Bloquear el sitio externo de pliegos para probar la instantánea, salvo en la prueba "en vivo"
let vivo = process.env.PLIEGOS_VIVO === '1';
if (!vivo) await pag.route('**/prosecretaria-parlamentaria-hsn.github.io/**', (r) => r.abort());

await pag.goto(URL); await pag.waitForSelector('.card');
ok((await pag.locator('.card').count()) === 13, '13 tarjetas');
ok((await pag.locator('.kpi .n').first().textContent()) === '13', 'KPI total = 13');
ok(await pag.locator('.origen-dato.inst').count() > 0 || vivo, 'Pliegos: instantánea cuando no hay red a HSN');
await pag.click('[data-f="senado"]'); ok((await pag.locator('.card').count()) === 4, 'Filtro Senado = 4');
await pag.click('[data-f="todos"]');
await pag.fill('#q', '0102-PE'); ok((await pag.locator('.card').count()) === 1, 'Buscador por expediente');
await pag.fill('#q', '');

// Visor: PDF digital chico
await pag.goto(URL + '#/doc/decreto-1433-26-mensaje-318'); await pag.waitForSelector('.v-pagina canvas');
ok(await pag.locator('#visor:not([hidden])').count() === 1, 'Visor abierto por enlace directo');
await pag.waitForSelector('.textLayer span');
ok((await pag.locator('.textLayer span').count()) > 0, 'Capa de texto presente (PDF digital)');
await pag.screenshot({ path: 'tests/salida/visor-digital.png' });
await pag.keyboard.press('ArrowRight'); await pag.waitForTimeout(500);
ok((await pag.inputValue('#v-num')) === '2', 'Flecha derecha → página 2');
ok(pag.url().includes('?p=2'), 'Hash actualizado con ?p=2');
await pag.click('#v-buscar'); await pag.fill('#v-bq', 'decreto'); await pag.press('#v-bq', 'Enter');
await pag.waitForSelector('#v-bres li'); ok(true, 'Búsqueda con resultados');
await pag.keyboard.press('Escape'); await pag.waitForTimeout(200);
ok(await pag.locator('#visor[hidden]').count() === 1, 'Esc cierra el visor');

// Escaneado de 129 páginas con rango
await reset();
await pag.goto(URL + '#/asunto/2/doc/cd-23-26-texto-media-sancion?p=100'); await pag.waitForSelector('.v-pagina canvas');
await pag.waitForTimeout(1500);
ok((await pag.inputValue('#v-num')) === '100', 'Enlace directo ?p=100');
let s = await stats(); const t1 = (s.bytes / 1048576).toFixed(1);
ok(s.bytes < 12 * 1048576, `CD 23/26 (36 MB) página 100: transferidos ${t1} MB`);
await pag.screenshot({ path: 'tests/salida/visor-escaneado.png' });

// Documento largo (709 págs.): la parte más extensa publicada (el original de 2.086 págs. se divide por instrumento)
await reset();
await pag.goto(URL + '#/asunto/9/doc/pe-367-26-arti-anexos?p=400'); await pag.waitForSelector('.v-pagina canvas');
await pag.waitForTimeout(1500); s = await stats();
const doc = (await (await fetch(URL + 'data/documentos.json')).json()).find((d) => d.id === 'pe-367-26-arti-anexos');
ok((await pag.inputValue('#v-num')) === '400', `Anexos ARTI (${(doc.bytes / 1048576).toFixed(1)} MB, ${doc.paginas} págs) página 400: transferidos ${(s.bytes / 1048576).toFixed(2)} MB`);

// Detalle y responsive
await pag.goto(URL + '#/asunto/9'); await pag.waitForSelector('.tbl-docs');
ok((await pag.locator('.tbl-docs tbody tr').count()) === 12, 'Detalle asunto 9: 12 documentos');
await pag.setViewportSize({ width: 375, height: 800 }); await pag.goto(URL + '#/'); await pag.waitForSelector('.card');
ok(await pag.evaluate(() => document.documentElement.scrollWidth <= 376), 'Sin desborde horizontal a 375 px');
await pag.screenshot({ path: 'tests/salida/movil.png' });
await pag.setViewportSize({ width: 1280, height: 900 }); await pag.goto(URL + '#/'); await pag.waitForSelector('.card');
await pag.screenshot({ path: 'tests/salida/inicio.png', fullPage: true });

ok(errores.filter((e) => !/Failed to load resource|ERR_FAILED|net::/.test(e)).length === 0, 'Sin errores de consola' + (errores.length ? ': ' + errores.join(' | ') : ''));
await nav.close(); srv.kill();
console.log(fallos ? `\n${fallos} fallas` : '\nTodo OK'); process.exit(fallos ? 1 : 0);
