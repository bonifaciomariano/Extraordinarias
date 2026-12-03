#!/usr/bin/env python3
"""Sincroniza data/pliegos_data.json (sección "Pliegos judiciales").

Solo usa la biblioteca estándar. Hace lo mismo que el sitio original, sin traer su marca:

  1. Baja la planilla maestra de pliegos (repo Pliegos-Poder-Judicial).
  2. Baja lo que dice el Senado de cada pliego (data/pliegos_senado.json del repo de HSN,
     que se actualiza solo dos veces por día leyendo las fichas de senado.gob.ar).
  3. Superpone lo segundo sobre lo primero. Solo adelanta etapas, nunca las retrasa:
     dado cuenta, orden del día, sanción o rechazo, y agrega los pliegos nuevos que el Senado
     ya recibió y la planilla todavía no tiene.
  4. Completa la fecha de la audiencia pública ya realizada con la agenda de reuniones de la Comisión
     de Acuerdos (data/agenda.json del repo de HSN). Solo completa lo vacío: nunca pisa la planilla.
  5. Escribe data/pliegos_data.json solo si hubo cambios. Si una descarga falla o viene vacía,
     no toca nada (queda la última copia buena).

Uso:  python scripts/sincronizar_pliegos.py
"""
import json
import os
import re
import sys
import unicodedata
import urllib.request
from datetime import datetime, timedelta, timezone

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SALIDA = os.path.join(RAIZ, "data", "pliegos_data.json")
URL_PLANILLA = os.getenv(
    "PLIEGOS_PLANILLA_URL",
    "https://raw.githubusercontent.com/bonifaciomariano/Pliegos-Poder-Judicial/main/pliegos_data.json")
URL_SENADO = os.getenv(
    "PLIEGOS_SENADO_URL",
    "https://raw.githubusercontent.com/Prosecretaria-Parlamentaria-HSN/hsn-sistema-legislativo/main/data/pliegos_senado.json")
URL_AGENDA = os.getenv(
    "PLIEGOS_AGENDA_URL",
    "https://raw.githubusercontent.com/Prosecretaria-Parlamentaria-HSN/hsn-sistema-legislativo/main/data/agenda.json")
RE_EXP = re.compile(r"^([A-ZÑ.]+)-(\d+)/(\d+)$")
UA = "Seguimiento-Extraordinarias/1.0 (sincronizacion de datos publicos)"


def bajar(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def categoria(tl):
    """Mismo orden de prioridad que el sitio original."""
    if not (tl.get("dado_cuenta") or {}).get("fecha"):
        return "dar_cuenta"
    if tl.get("sancion"):
        return "sancionado"
    if tl.get("rechazo"):
        return "rechazado"
    if tl.get("orden_del_dia"):
        return "con_od"
    return "sin_audiencia"


def _od(z):
    return {"numero": z["od"]["numero"], "anio": z["od"].get("anio") or "",
            "fecha_dictamen": z["od"].get("fecha"), "firmantes": None}


def superponer(data, senado):
    por_exp = senado.get("pliegos") or {}
    log = []

    existentes = {p.get("expediente") for p in data.get("pliegos", [])}
    agregados = []
    for exp, z in por_exp.items():
        n = z.get("nuevo")
        if not n or exp in existentes:
            continue
        tl = {
            "ingreso": z.get("ingreso"),
            "dado_cuenta": {"sesion": (z.get("dae") or "").split("/")[0], "fecha": z.get("dado_cuenta")},
            "audiencia": None,
            "orden_del_dia": _od(z) if z.get("od") else None,
            "sancion": z.get("sancion_fecha") if z.get("sancion") == "aprobada" else None,
            "rechazo": z.get("sancion_fecha") if z.get("sancion") == "rechazada" else None,
        }
        agregados.append({
            "expediente": exp, "url": n["url"], "candidato": n["candidato"], "cargo": n["cargo"],
            "provincia": n["provincia"], "rango": n["rango"], "fuero": n["fuero"],
            "categoria": categoria(tl), "timeline": tl,
            "audiencia_programada": None, "audiencia_sin_dictamen": False,
        })
        log.append("nuevo %s (%s)" % (exp, n["candidato"]))
    if agregados:
        def clave(p):
            m = re.match(r"PE-(\d+)/(\d{2})", p.get("expediente", ""))
            return (int(m.group(2)), int(m.group(1))) if m else (0, 0)
        data["pliegos"] = sorted(list(data.get("pliegos", [])) + agregados, key=clave, reverse=True)
        data["total"] = len(data["pliegos"])
        provs = set(data.get("provincias") or []) | {a["provincia"] for a in agregados}
        data["provincias"] = sorted(
            provs, key=lambda x: "".join(c for c in unicodedata.normalize("NFD", x) if unicodedata.category(c) != "Mn"))

    for p in data.get("pliegos", []):
        z = por_exp.get(p.get("expediente"))
        if not z:
            continue
        tl = p.setdefault("timeline", {})
        antes = p.get("categoria")
        dc = tl.get("dado_cuenta") or {}
        if not dc.get("fecha") and z.get("dado_cuenta"):
            tl["dado_cuenta"] = {"sesion": dc.get("sesion") or (z.get("dae") or "").split("/")[0], "fecha": z["dado_cuenta"]}
        if not tl.get("orden_del_dia") and z.get("od"):
            tl["orden_del_dia"] = _od(z)
        if z.get("sancion") == "aprobada" and not tl.get("sancion"):
            tl["sancion"] = z.get("sancion_fecha")
        elif z.get("sancion") == "rechazada" and not tl.get("rechazo"):
            tl["rechazo"] = z.get("sancion_fecha")
        p["categoria"] = categoria(tl)
        if p["categoria"] != antes:
            log.append("%s: %s -> %s" % (p.get("expediente"), antes, p["categoria"]))
    return data, log


def _fecha_reunion(r):
    """La agenda trae 'fecha' como dd/mm y 'hora' como hh:mm; el año sale del número de boletín (nn/AA)."""
    try:
        dd, mm = (int(x) for x in r["fecha"].split("/")[:2])
        hh, mi = (int(x) for x in (r.get("hora") or "00:00").split(":")[:2])
        anio = 2000 + int((r.get("boletin_numero") or "").split("/")[1])
        return datetime(anio, mm, dd, hh, mi)
    except (KeyError, ValueError, IndexError, AttributeError):
        return None


def marcar_audiencias(data, agenda):
    """timeline.audiencia = fecha de la audiencia pública ya realizada, según la agenda de la Comisión de Acuerdos
    (reuniones con modalidad AUDIENCIA PÚBLICA, no suspendidas y con fecha/hora ya pasada, cuyo temario cita al pliego)."""
    ahora = datetime.now(timezone(timedelta(hours=-3))).replace(tzinfo=None)
    por_exp = {}
    for r in (agenda or {}).get("reuniones", []):
        if r.get("suspendida") or "AUDIENCIA" not in (r.get("modalidad") or "").upper():
            continue
        if not any("ACUERDOS" in (c or "").upper() for c in (r.get("comisiones") or [])):
            continue
        fecha = _fecha_reunion(r)
        if not fecha:
            continue
        for t in r.get("temario") or []:
            m = RE_EXP.match((t.get("numero") or "").strip().upper())
            if m and m.group(1).replace(".", "") == "PE":
                por_exp.setdefault("PE-%d/%02d" % (int(m.group(2)), int(m.group(3)) % 100), []).append(fecha)
    marcados = 0
    for p in data.get("pliegos", []):
        pasadas = [f for f in por_exp.get(p.get("expediente"), []) if f <= ahora]
        tl = p.setdefault("timeline", {})
        if pasadas and not tl.get("audiencia"):
            tl["audiencia"] = max(pasadas).strftime("%d/%m/%Y")
            marcados += 1
    if marcados:
        print("  pliegos: %d con audiencia pública realizada según la agenda" % marcados)
    return data


def main():
    try:
        planilla = bajar(URL_PLANILLA)
    except Exception as e:
        print("AVISO: no se pudo bajar la planilla (%s); no se modifica nada." % e)
        return 0
    if not isinstance(planilla.get("pliegos"), list) or not planilla["pliegos"]:
        print("AVISO: la planilla vino sin pliegos; no se modifica nada.")
        return 0

    senado = {}
    try:
        senado = bajar(URL_SENADO)
    except Exception as e:
        print("AVISO: no se pudo bajar lo del Senado (%s); se publica solo la planilla." % e)

    try:
        agenda = bajar(URL_AGENDA)
    except Exception as e:
        print("AVISO: no se pudo bajar la agenda (%s); no se completan audiencias." % e)
        agenda = None
    datos, log = superponer(planilla, senado)
    marcar_audiencias(datos, agenda)
    for linea in log:
        print("  pliegos:", linea)
    datos["senado_generado"] = senado.get("generado")

    nuevo = json.dumps(datos, ensure_ascii=False, indent=1) + "\n"
    try:
        with open(SALIDA, encoding="utf-8") as f:
            if f.read() == nuevo:
                print("Sin cambios en los pliegos (%d)." % len(datos["pliegos"]))
                return 0
    except OSError:
        pass
    with open(SALIDA, "w", encoding="utf-8", newline="\n") as f:
        f.write(nuevo)
    print("Pliegos actualizados: %d (planilla al %s, Senado al %s)." % (
        len(datos["pliegos"]), datos.get("generado_al"), datos.get("senado_generado")))
    return 0


if __name__ == "__main__":
    sys.exit(main())
