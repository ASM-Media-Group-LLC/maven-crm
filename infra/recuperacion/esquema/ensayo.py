#!/usr/bin/env python3
"""Ensayo KASH. Solo estructura. No enlaza proyectos, restaura datos ni lanza Docker."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import uuid

CORTE = "20261116021651"
ETIQUETA = "maven.ensayo"
ID = re.compile(r"(?i)\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b")
JWT = re.compile(r"eyJ[\w-]{6,}(?:\.[\w-]*){1,2}")
CORREO = re.compile(r"[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}")
URL = re.compile(r"(?i)(?:https?|wss?)://[a-z0-9._:-]+")
ORIGEN = re.compile(r"(?i)\b[a-z]{20}(?=\.supabase\.)|lsagslbkliprespbyhts|ezeigddgkaemxpshghmu|glzncicyfrjidvkjjaig")
BLOQUEO = re.compile(
    r"(?im)^\s*\\|^\s*(?:COPY\s|CREATE\s+DATABASE|ALTER\s+SYSTEM|BEGIN;|COMMIT;)"
    r"|\b(?:cron\s*\.\s*(?:un)?schedule|net\s*\.\s*http_post|supabase_functions|dblink_connect)\b"
    r"|(?:postgres(?:ql)?://|sb_(?:secret|publishable)_|BEGIN [\w ]*PRIVATE KEY|Bearer [a-z0-9_./+-]{15,})"
)
AQUI = Path(__file__).resolve().parent


def fuentes(repo):
    base = repo / "infra/casas/molde"
    posteriores = sorted(p for p in (repo / "supabase/migrations").glob("*.sql")
                         if re.match(r"^\d{14}_", p.name) and p.name[:14] > CORTE)
    if len(posteriores) != 143:
        raise ValueError("Se esperaban las 143 migraciones revisadas. Revisar el corte antes de continuar.")
    return [base / "esquema.sql", base / "extras.sql"] + posteriores


def sanear(nombre, sql):
    # Solo se modifica la copia en memoria. La primera migración requiere cuatro
    # usuarios que aquí no existen. Se conserva su tabla, sin asignar personas.
    if nombre == "20261116150000_supervisores_anfitriones_en_todas.sql":
        inicio, marca, _ = sql.partition("create temp table _sup")
        if not marca:
            raise ValueError("Cambió el paso de asignación de anfitriones")
        sql = inicio
    # Quitar comentarios de línea y notas de personas. No tocar guiones dentro de literales.
    sql = re.sub(r"(?m)^[ \t]*--[^\n]*", "", sql)
    sql = re.sub(r"(?m)([;,])[ \t]+--[^\n]*$", r"\1", sql)
    sql = JWT.sub("SIN_ACCESO", sql)
    sql = re.sub(r"(?i)\bBasic [\w+/=-]{12,}", "Basic SIN_ACCESO", sql)
    sql = CORREO.sub("prueba@example.invalid", sql)
    sql = URL.sub("https://ensayo.invalid", sql)
    sql = ORIGEN.sub("localensayo", sql)
    sql = re.sub(r"(?i)(?:[\w-]+\.)*(?:kashagency\.me|maven-ai\.me|supabase\.co)\b", "ensayo.invalid", sql)
    sql = ID.sub(lambda m: str(uuid.uuid5(uuid.NAMESPACE_URL, "ensayo:" + m[0]))
                 if uuid.UUID(m[0]).int else m[0], sql)
    sql = re.sub(r"(?im)^CREATE EXTENSION IF NOT EXISTS \"(?:pg_net|pg_cron)\".*?;$", "", sql)
    sql = re.sub(r'(?i)\b(?:cron|net)\.', "maven_ensayo.", sql)
    comprobar(sql)
    return sql


def comprobar(sql):
    limpio = sql.replace("prueba@example.invalid", "").replace("https://ensayo.invalid", "")
    if any(p.search(limpio) for p in (JWT, CORREO, URL, ORIGEN, BLOQUEO)):
        raise ValueError("Se detectó una instrucción no permitida o un destino sin sanear")


def generar(repo, compatibilidad=False):
    entradas = fuentes(repo)
    huella = hashlib.sha256()
    piezas = []
    for archivo in entradas:
        contenido = archivo.read_bytes()
        huella.update(archivo.name.encode() + b"\0" + contenido + b"\0")
        piezas.append(sanear(archivo.name, contenido.decode("utf-8")))
    if huella.hexdigest() != HUELLA:
        raise ValueError("El molde o las migraciones cambiaron. Requieren revisión.")
    partes = [("aislamiento", (AQUI / "inicio.sql").read_text(encoding="utf-8"))]
    if compatibilidad:
        partes.append(("simulaciones_parciales", (AQUI / "compatibilidad.sql").read_text(encoding="utf-8")))
    for archivo, sql in zip(entradas, piezas):
        if archivo.name == "20261123061204_posiciones_personas_revision.sql":
            partes.append(("empresa_ficticia", (AQUI / "empresa_ficticia.sql").read_text(encoding="utf-8")))
        partes.append((archivo.name, sql))
    partes.append(("verificacion", (AQUI / "verificar.sql").read_text(encoding="utf-8")))
    # Una sola transacción. ON_ERROR_STOP cierra la sesión en el primer fallo
    # y PostgreSQL revierte también los pasos que ya se habían aplicado.
    return "BEGIN;\n" + "".join(
        "-- PASO " + nombre + "\nRESET ALL;\nSET LOCAL search_path = public, extensions;\n"
        "SET LOCAL statement_timeout='90s';\n" + sql.strip() + "\n"
        for nombre, sql in partes
    ) + "COMMIT;\n"


def diagnostico(datos, error):
    causa = next((l for l in error.splitlines() if re.search(r"\b(?:ERROR|FATAL|PANIC):", l)), None)
    if causa is None:
        causa = next((l for l in error.splitlines() if l.strip() and
                      not re.search(r"\b(?:NOTICE|HINT|DETAIL|WARNING|INFO|CONTEXT):", l)), "sin detalle")
    n = re.search(r"psql:[^:]+:(\d+):", causa)
    fila = int(n[1]) if n else 0
    pasos = [l[8:] for l in datos.decode().splitlines()[:fila] if l.startswith("-- PASO ")]
    causa = re.sub(r"'[^']*'", "'…'", causa)
    return "Fallo en %s, línea %s. %s" % (pasos[-1] if pasos else "conexión local", fila, causa[:230])


def guardar(ruta, datos):
    fd = os.open(ruta, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as salida:
        salida.write(datos)


def validar(info):
    if (info["Config"]["Labels"] or {}).get(ETIQUETA) != "esquema":
        raise ValueError("Falta la etiqueta maven.ensayo=esquema")
    host = info["HostConfig"]
    if (not info["State"]["Running"] or host["NetworkMode"] != "none" or
            host.get("Privileged") or host.get("PortBindings") or host.get("Binds") or
            any(m["Type"] != "tmpfs" for m in info["Mounts"]) or
            set(info["NetworkSettings"]["Networks"]) - {"none"}):
        raise ValueError("Se exige un contenedor desechable, sin red, puertos ni discos persistentes")
    return info["Id"]


def ensayar(nombre, datos, usuario):
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]*", nombre):
        raise ValueError("Nombre de contenedor inválido")
    if os.environ.get("DOCKER_HOST", "").startswith(("tcp:", "ssh:", "http:","https:")):
        raise ValueError("Se requiere Docker local")
    docker = ["docker", "--context", "default"]
    # No leer las variables de entorno del contenedor.
    fmt = '[{{json .Id}},{{json .Config.Labels}},{{json .State.Running}},{{json .HostConfig.NetworkMode}},{{json .HostConfig.Privileged}},{{json .HostConfig.PortBindings}},{{json .HostConfig.Binds}},{{json .Mounts}},{{json .NetworkSettings.Networks}}]'
    raw = subprocess.check_output(docker + ["inspect", "--type", "container", "--format", fmt, nombre])
    ident, labels, running, network, privileged, ports, binds, mounts, networks = json.loads(raw)
    contenedor = validar(dict(Id=ident, Config=dict(Labels=labels), State=dict(Running=running),
                       HostConfig=dict(NetworkMode=network, Privileged=privileged, PortBindings=ports, Binds=binds),
                       Mounts=mounts, NetworkSettings=dict(Networks=networks)))
    comando = docker + ["exec", "-i", contenedor, "env", "-i", "PATH=/usr/local/bin:/usr/bin:/bin:/usr/lib/postgresql/17/bin",
                       "psql", "-w", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=terse",
                       "-U", usuario, "-h", "/var/run/postgresql", "-p", "5432", "-d", "postgres", "-f", "-"]
    prueba = subprocess.run(comando, input=datos, capture_output=True, timeout=480)
    if prueba.returncode:
        error = prueba.stderr.decode("utf-8", errors="replace")
        raise ValueError(diagnostico(datos, error))
    resultado = json.loads(prueba.stdout.decode().splitlines()[-1])
    print(json.dumps(resultado, ensure_ascii=False, indent=2))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    sub = cli.add_subparsers(dest="modo", required=True)
    generar_cli = sub.add_parser("preparar")
    generar_cli.add_argument("--repo", type=Path, default=Path.cwd())
    generar_cli.add_argument("--compatibilidad", action="store_true")
    generar_cli.add_argument("--salida", type=Path, required=True)
    correr = sub.add_parser("probar")
    correr.add_argument("--sql", type=Path, required=True)
    correr.add_argument("--contenedor", required=True)
    correr.add_argument("--usuario", choices=["supabase_admin", "postgres"], default="supabase_admin")
    opts = cli.parse_args()
    if opts.modo == "preparar":
        datos = generar(opts.repo, opts.compatibilidad).encode("utf-8")
        if hashlib.sha256(datos).hexdigest() not in PERMITIDAS:
            raise ValueError("Cambió el SQL de ensayo. Revisar antes de usarlo.")
        guardar(opts.salida, datos)
        print("Molde, extras y 143 migraciones preparados. SHA256", hashlib.sha256(datos).hexdigest())
    else:
        datos = opts.sql.read_bytes()
        if hashlib.sha256(datos).hexdigest() not in PERMITIDAS:
            raise ValueError("Paquete no reconocido")
        ensayar(opts.contenedor, datos, opts.usuario)


HUELLA = "bd91bbbf56266ae6416e4606e90d948913f80ddea04d0c9a73a843e1dd37ea35"
PERMITIDAS = {
    "5c93584b61f2275a4f96dc891b70374ab071b7447bd16a6e4c4b2e02b22ec50c",
    "b76656263cd6d5813e2e5a31eb15c2a5e70d422e39c8795c142f4bd18e48bdd1",
}
if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.SubprocessError) as e:
        sys.exit(str(e))
