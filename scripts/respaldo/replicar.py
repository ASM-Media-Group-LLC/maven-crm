"""Copias cifradas por proyecto. Cada disco comprueba los bytes antes de publicar."""
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys

# Solo se reciben archivos sellados. No se monta un volumen sobre carpetas de la Mac.
RECEPTOR = r'''
import hashlib, os, plistlib, re, shutil, stat, subprocess, sys, tempfile
from pathlib import Path
os.umask(0o077)
disk, uuid, project, stamp, name, size, digest = sys.argv[1:]
size = int(size)
def check(ok):
    if not ok:
        raise RuntimeError("Verificación del destino fallida")
def verify(p):
    check(stat.S_ISREG(p.lstat().st_mode) and p.stat().st_size == size)
    h = hashlib.sha256()
    with p.open('rb') as f:
        for part in iter(lambda:f.read(1024*1024),b''):
            h.update(part)
    check(h.hexdigest() == digest)

check(disk in ("NAS1","NAS2"))
check(all(re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9_.-]{0,119}',v)
          for v in (project,stamp,name)))
check(name.endswith('.gpg') and size > 0 and re.fullmatch(r'[a-f0-9]{64}',digest))
vol = Path('/Volumes') / disk
def volume():
    info = plistlib.loads(subprocess.check_output(['/usr/sbin/diskutil','info','-plist',str(vol)]))
    check(vol.is_mount() and not vol.is_symlink() and info['VolumeUUID'].upper()==uuid)
volume()
folder = vol
for part in ('Respaldos-ASM',project,stamp):
    folder /= part
    folder.mkdir(mode=0o700,exist_ok=True)
    info=folder.lstat()
    check(stat.S_ISDIR(info.st_mode) and info.st_dev==vol.stat().st_dev
          and info.st_uid==os.getuid() and not info.st_mode & 0o077)
dest = folder/name
if not dest.exists():
    check(not dest.is_symlink() and shutil.disk_usage(vol).free > size + 100*1024**3)
    print('SEND',flush=True)
    with tempfile.NamedTemporaryFile(dir=folder) as tmp:
        remaining = size
        while remaining:
            block=sys.stdin.buffer.read(min(remaining,1024*1024))
            check(bool(block))
            tmp.write(block)
            remaining-=len(block)
        tmp.flush()
        os.fsync(tmp.fileno())
        verify(Path(tmp.name))
        volume()
        os.link(tmp.name,dest)
verify(dest)
# Publicar la suma al final. Nunca se reemplaza un archivo ni su sello.
seal=folder/(name+'.sha256')
line=(digest+'  '+name+'\n').encode()
if not seal.exists():
    with tempfile.NamedTemporaryFile(dir=folder) as tmp:
        tmp.write(line)
        tmp.flush()
        os.fsync(tmp.fileno())
        os.link(tmp.name,seal)
check(stat.S_ISREG(seal.lstat().st_mode) and seal.read_bytes()==line)
print('OK '+digest,flush=True)
'''

def sha(p):
    h = hashlib.sha256()
    with p.open("rb") as f:
        for block in iter(lambda: f.read(1024**2), b""):
            h.update(block)
    return h.hexdigest()


def send(path, disk, volumes, project, stamp, digest, host="mini5"):
    if disk not in ("NAS1","NAS2") or not re.fullmatch(r"[0-9A-F-]{36}", volumes[disk]):
        raise ValueError("Identificador de disco incorrecto")
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]{0,119}",host):
        raise ValueError("Destino incorrecto")
    if path.is_symlink() or not path.is_file() or path.suffix != ".gpg" or sha(path)!=digest:
        raise ValueError("Sello local o archivo incorrecto")
    # El trabajador usa GnuPG binario con clave pública. No admitir llaves ni texto.
    with path.open("rb") as f:
        first=f.read(1)
        custody=(project=="emergencia" and stamp=="custodia-v1" and
                 path.name=="llaves-recuperacion-v1.tar.gpg" and first in (b"\x8c",b"\xc3"))
        if not custody and first not in (b"\x84",b"\x85",b"\x86",b"\xc1"):
            raise ValueError("No se reconoce un mensaje cifrado para el custodio")
    args = ["/opt/homebrew/bin/python3","-c",RECEPTOR,disk,volumes[disk],project,
            stamp,path.name,str(path.stat().st_size),digest]
    command = ["/usr/bin/ssh","-T","-o","BatchMode=yes","-o","StrictHostKeyChecking=yes",
               "-o","ConnectTimeout=15","-o","ServerAliveInterval=20","-o",
               "ServerAliveCountMax=3",host,shlex.join(args)]
    with subprocess.Popen(command,stdin=subprocess.PIPE,stdout=subprocess.PIPE) as p:
        reply = p.stdout.readline().strip()
        if reply == b"SEND":
            with path.open("rb") as f:
                for block in iter(lambda: f.read(1024**2),b""):
                    p.stdin.write(block)
            p.stdin.close()
            reply = p.stdout.readline().strip()
        if p.wait(timeout=180) or reply != ("OK "+digest).encode():
            raise RuntimeError("Réplica sin verificar en "+disk)


def import_verified(source, config, project, stamp):
    volumes=json.loads(config.read_text())
    files = []
    for line in (source/"SHA256SUMS").read_text().splitlines():
        digest,name=line.split("  ",1)
        if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]+\.gpg",name):
            raise ValueError("Ruta de archivo incorrecta")
        path=source/name
        if path.is_symlink() or sha(path)!=digest:
            raise ValueError("Archivo local incorrecto")
        files.append((path,digest))
    if not files:
        raise ValueError("Inventario vacío")
    for path,digest in sorted(files,key=lambda row:row[0].stat().st_size):
        for disk in ("NAS1","NAS2"):
            send(path,disk,volumes,project,stamp,digest)
            print(project,disk,path.name,"verificado",flush=True)


if __name__=="__main__":
    os.umask(0o077)
    import_verified(Path(sys.argv[1]),Path(sys.argv[2]),*sys.argv[3:])
