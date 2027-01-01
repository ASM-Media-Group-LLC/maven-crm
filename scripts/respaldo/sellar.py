"""Empaquetar los lotes ya cotejados e inventario para recuperación independiente."""
import json
import os
from pathlib import Path
import re
import subprocess as sp
import sys
from codigo import encrypt
from replicar import send, sha
from validar import keyring, check_tables, require, GPG


def package(root, project, stamp, key):
    require(all(re.fullmatch("[a-z0-9-]+",v) for v in (project,stamp)), "Destino incorrecto")
    config=root/".control"
    volumes=json.loads((config/"proyectos.json").read_text())["volumenes"]
    batches=root/project/stamp
    catalog=config/(project+"-tablas.json")
    index=batches/"inventario.json"
    with keyring([key]) as home:
        check_tables(home,batches,project,json.loads(catalog.read_text()))
        fingerprint=sp.check_output([GPG,"--homedir",home,"--batch","--with-colons",
                                     "--list-keys"],stderr=sp.DEVNULL).decode()
        fingerprint=next(s.split(":")[9] for s in fingerprint.splitlines() if s.startswith("fpr:"))
        public=sp.check_output([GPG,"--homedir",home,"--batch","--export",fingerprint])
    sp.run([GPG,"--homedir",str(config/"publico"),"--batch","--quiet","--import"],
           input=public,check=True,stderr=sp.DEVNULL)
    if not index.exists():
        with index.open("xb") as f:
            f.write(catalog.read_bytes())
    require(sha(index)==sha(catalog),"Cambió el inventario")
    files=[line.split("  ")[1] for line in (batches/"SHA256SUMS").read_text().splitlines()]
    dest=batches/"tablas.tar.gpg"
    seal=batches/"sello"
    if not dest.exists():
        encrypt(config,fingerprint,["/usr/bin/tar","-C",str(batches),"-cf","-",
                                    "inventario.json","SHA256SUMS",*files],dest)
        with seal.open("x") as f:
            f.write(sha(dest))
    require(sha(dest)==seal.read_text(),"Sello incorrecto")
    errors=[]
    for disk in ("NAS1","NAS2"):
        try:
            send(dest,disk,volumes,project,stamp,sha(dest))
            print(project,disk,"verificado",flush=True)
        except Exception:
            errors.append(disk)
    require(not errors,"Revisar discos "+",".join(errors))


if __name__=="__main__":
    os.umask(0o077)
    package(Path(sys.argv[1]),sys.argv[2],sys.argv[3],Path(sys.argv[4]))
