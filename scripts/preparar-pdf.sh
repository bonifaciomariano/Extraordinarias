#!/usr/bin/env bash
# Prepara un PDF para publicarlo: lo copia entero o extrae un rango de páginas
# SIN alterar el contenido de las páginas (qpdf), y luego recalcula en
# data/documentos.json los campos paginas, bytes y sha256 de lo publicado.
#
# Uso:
#   scripts/preparar-pdf.sh ENTRADA.pdf SALIDA.pdf            # copia optimizada, sin cambiar contenido
#   scripts/preparar-pdf.sh ENTRADA.pdf SALIDA.pdf 47-63      # solo esas páginas (dividir)
#
# Después de cada tanda ejecutar:  node scripts/manifiesto.js
# Regla: ningún archivo publicado debe superar 50 MB (GitHub avisa a 50 y bloquea a 100).
set -euo pipefail

ENTRADA="${1:?Falta el PDF de entrada}"
SALIDA="${2:?Falta la ruta de salida}"
RANGO="${3:-}"

if ! command -v qpdf >/dev/null 2>&1; then
  for d in "/c/Program Files/qpdf"*/bin; do [ -d "$d" ] && PATH="$PATH:$d"; done
fi
command -v qpdf >/dev/null 2>&1 || { echo "Falta qpdf (winget install QPDF.QPDF)"; exit 1; }

mkdir -p "$(dirname "$SALIDA")"
if [ -n "$RANGO" ]; then
  qpdf "$ENTRADA" --pages . "$RANGO" -- --object-streams=generate "$SALIDA"
else
  qpdf "$ENTRADA" --object-streams=generate "$SALIDA"
fi

BYTES=$(stat -c %s "$SALIDA")
echo "$SALIDA: $(qpdf --show-npages "$SALIDA") páginas, $((BYTES/1024/1024)) MB"
if [ "$BYTES" -gt $((50*1024*1024)) ]; then
  echo "AVISO: supera 50 MB. Dividilo en partes más chicas." >&2
  exit 2
fi
