# Seguimiento del temario · Sesiones Extraordinarias 2026

Micrositio estático (HTML/CSS/JS, sin backend ni build) para seguir los asuntos del temario de las Sesiones Extraordinarias 2026, con un visor propio que muestra los PDF originales. Sitio sin marca institucional: el nombre, la entidad, el pie y el logo se cambian en `data/config.json`.

URL pública (GitHub Pages): https://bonifaciomariano.github.io/Extraordinarias/

## Ver el sitio en tu computadora

```
npm install        # solo la primera vez (instala Playwright para las pruebas)
npm run servir     # abre http://localhost:8080/
npm run validar    # valida los JSON y los archivos
npm test           # pruebas de extremo a extremo
```

## Publicar en GitHub Pages

Settings → Pages → Source: *Deploy from a branch* → rama `main`, carpeta `/ (root)`. Las rutas son relativas, así que funciona bajo `/Extraordinarias/`.

## Cómo actualizar

- **Estado de un asunto:** editar su bloque en `data/temario.json` (`estado`, `etapa` = índice en `pasos`, `hitos`, `od_actual`, `actualizado` en DD-MM-AAAA) y hacer commit. Lo no confirmado se deja con `"verificado": false` y se ve en ámbar.
- **Agregar un asunto:** nuevo objeto en `data/temario.json` con los mismos campos; los KPI y los gráficos se calculan solos.
- **Agregar un documento:** copiar el PDF a `pdf/`, agregar su entrada en `data/documentos.json` (con `"archivo": "pdf/xxx.pdf"` y `"origen"`), listar su `id` en `documentos` del asunto, y ejecutar `node scripts/manifiesto.js` (calcula páginas, tamaño y sha256) y `npm run validar`.
- **PDF grande (> ~40 MB):** dividir sin alterar páginas con `scripts/preparar-pdf.sh ENTRADA.pdf pdf/salida.pdf 47-63` (usa qpdf). GitHub avisa a 50 MB y bloquea a 100 MB; no usar Git LFS. Los originales viven en `fuentes/`, que **no se sube** (está en `.gitignore`).
- **Pliegos:** la sección `#/pliegos` lee `data/pliegos_data.json`, que se actualiza sola dos veces por día (9:00 y 22:00 de Argentina) con `.github/workflows/pliegos.yml` → `scripts/sincronizar_pliegos.py`. Ese script baja la planilla maestra (repo `Pliegos-Poder-Judicial`) y lo que informa el Senado (`data/pliegos_senado.json` del repo de HSN), los combina y guarda el resultado solo si hubo cambios. También se puede correr a mano desde la pestaña Actions (*Run workflow*) o con `python scripts/sincronizar_pliegos.py`. Si una descarga falla, queda la última copia buena.

## Visor de PDF

pdf.js 4.10.38 autoalojado en `vendor/` (con el worker, cmaps y fuentes). Muestra el PDF original; la capa de texto es invisible y solo permite seleccionar y buscar. Atajos: ← → páginas, + − zoom, Esc cierra. Enlaces directos: `#/asunto/4/doc/<id>?p=12`.

Nota técnica: se usa `disableStream: true` (en lugar de `false`) porque con streaming pdf.js seguía descargando el archivo entero en segundo plano; así, abrir la página 100 de un PDF de 36 MB transfiere ~1,6 MB.

## Documentos

Los 25 documentos están cargados. El archivo de 2.086 páginas del PE 367/26 se dividió por instrumento (nota/mensaje/proyecto, Budapest, Singapur, Madrid, Bruselas, Ginebra/La Haya, PLT, Board of Peace, ARTI en español, anexos del ARTI, ARTI en inglés y protocolo de enmienda). Los escaneados sin capa de texto (por ejemplo CD 23/26, Decreto 1442/2026) no permiten búsqueda; el OCR es opcional (`ocrmypdf --skip-text --output-type pdf --optimize 1 -l spa`, solo para menos de ~200 páginas).

## Pendientes / por verificar

- Asuntos 12 y 13 (Decreto 1442/2026): giro a comisiones en Diputados por verificar.
- OCR de escaneados chicos (opcional).
