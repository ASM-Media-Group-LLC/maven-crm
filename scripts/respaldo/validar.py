"""Comprobar sin escribir en Supabase ni revelar filas en el informe."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess as sp
import tempfile
from contextlib import contextmanager

from replicar import sha

GPG = "/opt/homebrew/bin/gpg"


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


@contextmanager
def keyring(keys):
    with tempfile.TemporaryDirectory(prefix="verif-", dir="/private/tmp") as home:
        try:
            sp.run([GPG, "--homedir", home, "--batch", "--quiet","--import", *keys],
                   check=True, stdout=sp.DEVNULL,stderr=sp.DEVNULL)
            yield home
        finally:
            sp.run(["/opt/homebrew/bin/gpgconf", "--homedir", home, "--kill", "all"],
                   stderr=sp.DEVNULL)


@contextmanager
def opened(home, path):
    with sp.Popen([GPG,"--homedir",home,"--batch","--quiet","--decrypt",str(path)],
                  stdout=sp.PIPE,stderr=sp.DEVNULL) as p:
        try:
            yield p.stdout
        finally:
            p.stdout.close()
        require(p.wait()==0,"No se pudo descifrar íntegramente")


def check_pack(stream):
    # Un paquete autónomo debe incluir los objetos de todas sus referencias.
    require(stream.readline() in (b"# v2 git bundle\n",b"# v3 git bundle\n"),"Formato desconocido")
    refs=0
    while True:
        line=stream.readline()
        if line==b"\n":
            break
        require(line and not line.startswith(b"-"),"Faltan requisitos del historial")
        if line.startswith(b"@"):
            require(line==b"@object-format=sha1\n","Formato de objetos no compatible")
        else:
            require(re.match(rb"^[a-f0-9]{40} refs/",line),"Referencia no válida")
            refs+=1
    require(refs>0,"Sin referencias")
    header=stream.read(12)
    require(header[:4]==b"PACK" and int.from_bytes(header[8:12],"big")>0,"Paquete vacío")
    # El formato de estos repositorios Git usa SHA-1 para el pie del pack.
    h=hashlib.sha1(header)
    tail=b""
    for part in iter(lambda:stream.read(1024**2),b""):
        chunk=tail+part
        h.update(chunk[:-20])
        tail=chunk[-20:]
    require(tail==h.digest(),"Paquete de Git incompleto")
    return refs


def collect(data,project,totals,keys,seen):
    require(data.get("version")==1 and data.get("proyecto")==project,"Proyecto incorrecto")
    require(data.get("datos"),"Faltan tablas")
    for record in data["datos"]:
        table=record["esquema"]+"."+record["tabla"]
        require(table in keys and record["inicio"]==totals.get(table,0),"Falta un tramo")
        require(isinstance(record["filas"],list) and len(record["filas"])==record["total"],"Faltan filas")
        if keys[table]:
            index=seen.setdefault(table,set())
            for row in record["filas"]:
                pk=tuple(row[k] for k in keys[table])
                require(None not in pk and pk not in index,"Identificador ausente o repetido")
                index.add(pk)
        totals[table]=record["inicio"]+record["total"]


def check_tables(home,root,project,expected):
    totals,seen={},{}
    keys={k:v["pk"] for k,v in expected.items()}
    lines=(root/"SHA256SUMS").read_text().splitlines()
    require(len(lines)>0,"Sin archivos")
    for i,line in enumerate(lines):
        name=f"lote-{i:04}.gpg"
        path=root/name
        require(not path.is_symlink() and line==sha(path)+"  "+name,"Lote alterado")
        with opened(home,path) as f:
            block=json.load(f)
        collect(block,project,totals,keys,seen)
    require(set(totals)==set(keys),"Tablas incompletas")
    changes=sum(totals[k]!=expected[k]["rows"] for k in keys)
    print(project,"tablas",len(keys),"filas",sum(totals.values()),"conteos distintos",changes,flush=True)
    require(changes==0,"Revisar diferencias con el inventario de filas")


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("project")
    parser.add_argument("key",type=Path)
    parser.add_argument("path",type=Path)
    parser.add_argument("--inventory",type=Path)
    o=parser.parse_args()
    with keyring([o.key]) as home:
        if o.inventory:
            check_tables(home,o.path,o.project,json.loads(o.inventory.read_text()))
        else:
            with opened(home,o.path) as stream:
                print(o.project,"referencias",check_pack(stream),flush=True)


if __name__=="__main__":
    os.umask(0o077)
    main()
