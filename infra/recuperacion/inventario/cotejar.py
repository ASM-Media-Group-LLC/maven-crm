"""Inventario privado. No conecta cuentas ni modifica permisos."""
import argparse
import json
import os
from collections import defaultdict
from html import escape
from pathlib import Path


def cargar(ruta):
    return json.loads(Path(ruta).read_text(encoding="utf-8"))


def texto(valores):
    return " · ".join(escape(str(x)) for x in valores if x) or "—"


def informe(origen, ficha, funciones, jornada):
    posiciones = ficha["baseline"]["positions"]
    vigentes = {p["name"]: p for p in posiciones}
    visibles = origen["filas"]
    if set(visibles) != set(vigentes):
        raise ValueError("Revisar la correspondencia de puestos y captura")
    por_nombre = defaultdict(list)
    for puesto, miembros in visibles.items():
        if len(set(miembros)) != len(miembros) or len(miembros) > vigentes[puesto]["assigned_people"]:
            raise ValueError("Hay duplicados o más personas visibles que asignaciones")
        for nombre in miembros:
            por_nombre[nombre].append(puesto)
    nombres = set(origen["octubre"]) | set(origen["noviembre"]) | set(por_nombre)
    detalles = {p["full_name"]: p for p in jornada["configuration"]}
    directorio = defaultdict(set)
    for c in origen["contactos"]:
        if c["name"] in nombres and c["email"]:
            directorio[c["name"]].add(c["email"])
    filas = []
    for nombre in sorted(nombres, key=lambda n: (n not in detalles, n not in directorio, n not in por_nombre, n)):
        octubre = origen["octubre"].get(nombre)
        puesto = texto(por_nombre.get(nombre, []))
        if nombre in detalles:
            persona = detalles[nombre]
            puesto += "<small>Jornada registrada posteriormente el 23/11</small>"
            puesto += texto(persona["posiciones"])
            reglas = ["horas" if persona["registra_horas"] else "sin horas",
                      "con comida" if persona["registra_comida"] else "sin comida",
                      "con baño" if persona["registra_bano"] else "sin baño"]
            puesto += "<small>" + texto(reglas) + "</small>"
        correos = sorted(directorio.get(nombre, []))
        candidato = texto(correos) if len(correos) == 1 else ("Ambiguo" if correos else "Sin cotejar")
        fuente = "Personas" if nombre in origen["noviembre"] else ""
        filas.append(f'<tr data-contacto="{int(len(correos)==1)}" data-puesto="{int(nombre in por_nombre)}">'
                     f'<td><b>{escape(nombre)}</b><small>{fuente}</small></td>'
                     f'<td>{texto([octubre])}</td><td>{puesto}</td><td>{candidato}</td></tr>')
    etiquetas = {f["key"]: f for f in funciones["permission_inventory"]}
    grupos = []
    total = 0
    for p in posiciones:
        nombre = p["name"]
        permisos = defaultdict(list)
        for k, valor in p["checks"].items():
            if valor is not True:
                raise ValueError("Verificar el formato de los permisos")
            f = etiquetas[k]
            permisos[f["row"]].append(f["label"])
        total += len(p["checks"])
        titulo = "Acceso completo" if p["full_access"] else str(len(p["checks"])) + " casillas"
        ambitos = {"all": "Toda la empresa", "self": "Propio", "subordinates": "Subordinados"}
        puntos = []
        for seccion, lista in sorted(permisos.items()):
            alcance = p["scopes"].get(seccion)
            etiqueta = ambitos.get(alcance, alcance) or "Sin alcance explícito"
            puntos.append(f'<li><b>{escape(seccion)}</b> · {escape(etiqueta)}<br>{texto(lista)}</li>')
        grupos.append(f'<details><summary>{escape(nombre)}<small>{titulo} · {p["assigned_people"]} asignaciones</small></summary>'
                      f'<p>Visibles en la captura del 23/11<br>{texto(visibles[nombre])}</p><ul>{"".join(puntos)}</ul></details>')
    indicadores = [(len(nombres), "nombres históricos"), (len(por_nombre), "con puesto visible en noviembre"),
                   (sum(len(d) == 1 for d in directorio.values()), "con un correo coincidente"),
                   (len(posiciones), "puestos guardados")]
    cifras = "".join(f'<div><strong>{v}</strong>{t}</div>' for v, t in indicadores)
    plantilla = Path(__file__).with_name("vista.html").read_text(encoding="utf-8")
    return (plantilla.replace("<!-- indicadores -->", cifras).replace("<!-- personas -->", "".join(filas))
            .replace("<!-- roles -->", "".join(grupos)).replace("<!-- total -->", str(total)))


def ejecutar():
    args = argparse.ArgumentParser()
    for campo in ["correspondencias", "puestos", "permisos", "jornada", "destino"]:
        args.add_argument(campo)
    opt = args.parse_args()
    html = informe(*(cargar(x) for x in (opt.correspondencias, opt.puestos, opt.permisos, opt.jornada)))
    os.umask(0o077)
    with open(opt.destino, "x", encoding="utf-8") as archivo:
        archivo.write(html)


if __name__ == "__main__":
    ejecutar()
