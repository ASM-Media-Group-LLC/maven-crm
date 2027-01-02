"""Respaldo del NAS. Solo publica archivos cifrados, sin rutas privadas en el informe."""
import base64
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
import fcntl
import hashlib
import http.client
import json
import os
from pathlib import Path
import plistlib
import re
import secrets
import shutil
import ssl
import stat
import struct
import subprocess as sp
import sys
import tempfile
import time
import urllib.parse

RUNTIME=Path(__file__).resolve().parent
ROOT=Path.home()/'Respaldos-ASM/Proyectos'
CTL=ROOT/'.control'
DISKS=('NAS1','NAS2')
DAY=86400
def require(valid, reason='Verificación fallida'):
    if not valid:
        raise ValueError(reason)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def hashfile(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()

def private(path):
    md=path.lstat()
    require(stat.S_ISREG(md.st_mode) and md.st_uid==os.getuid() and not md.st_mode&0o077)
    return path

def directory(path,dev=None):
    path.mkdir(exist_ok=True,mode=0o700)
    md=path.lstat()
    require(stat.S_ISDIR(md.st_mode) and md.st_uid==os.getuid() and not md.st_mode&0o077
            and (dev is None or md.st_dev==dev),'Revisar directorio')
    return path

def atomic(path,data,replace=False):
    if path.exists() and not replace:
        require(hashfile(private(path))==digest(data),'Archivo anterior diferente')
        return
    fd,temp=tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd,'wb') as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        if replace:
            os.replace(temp,path)
        else:
            try:
                os.link(temp,path)
            except FileExistsError:
                require(hashfile(private(path))==digest(data),'Conflicto al publicar')
    finally:
        Path(temp).unlink(missing_ok=True)

def encode(x):
    return json.dumps(x,separators=(',',':'),sort_keys=True).encode()

def read_volumes():
    cfg=json.loads(private(CTL/'proyectos.json').read_text())['volumenes']
    results={}
    for disk in DISKS:
        try:
            root=Path('/Volumes')/disk
            info=plistlib.loads(sp.check_output(['/usr/sbin/diskutil','info','-plist',root],timeout=50))
            require(root.is_mount() and not root.is_symlink() and info['VolumeUUID'].upper()==cfg[disk])
            require(shutil.disk_usage(root).free>100*1024**3)
            results[disk]=directory(root/'Respaldos-ASM',root.stat().st_dev)
        except Exception:
            print(disk,'destino no disponible',flush=True)
    return results

def volumes():
    results={}
    for i in range(3):
        results=read_volumes()
        if set(results)==set(DISKS): return results
        if i<2: time.sleep(5)
    require(results,'Sin discos')
    return results

def dirs(targets,slug,label):
    require(re.fullmatch('[a-z0-9-]+',slug) and re.fullmatch('[a-zA-Z0-9-]+',label))
    paths=[]
    for v in targets.values():
        dev=v.stat().st_dev
        require(v.parent.is_mount() and dev==v.parent.stat().st_dev)
        paths.append(directory(directory(v/slug,dev)/label,dev))
    return paths

def publish(paths,name,cipher):
    require(re.fullmatch('[a-z0-9-]+[.]gpg',name) and len(cipher)>64 and
            cipher[0] in (132,133,134,193),'Falta cifrar')
    h=digest(cipher)
    for path in paths:
        file=path/name
        atomic(file,cipher)
        require(hashfile(private(file))==h,'Falló la lectura')
        atomic(path/(name+'.sha256'),(h+'  '+name+'\n').encode())
    return h

def request(project,action,**kw):
    body=encode(dict(accion=action,ms=time.time_ns()//1000000,nonce=secrets.token_hex(16),**kw))
    sign=sp.check_output([RUNTIME/'firmar','firmar',project],
        input=b'respaldo-v1\n'+project.encode()+b'\n'+body,stderr=sp.DEVNULL,timeout=15).strip().decode()
    require(len(base64.b64decode(sign))==64)
    con=http.client.HTTPSConnection(project+'.supabase.co',timeout=110)
    con.request('POST','/functions/v1/respaldo-privado-v1',body,
                {'Content-Type':'application/json','X-Firma':sign,'Accept-Encoding':'identity'})
    response=con.getresponse()
    if response.status!=200:
        con.close()
        raise ConnectionError('HTTP '+str(response.status))
    return con,response

def control(project,action,**kw):
    for retry in range(3):
        try:
            con,res=request(project,action,**kw)
            try:
                return json.loads(res.read(3000000))
            finally:
                con.close()
        except Exception:
            if retry==2: raise
            time.sleep(2**retry)

class Cipher:
    def __init__(self,slug):
        self.proc=sp.Popen(['/opt/homebrew/bin/node',RUNTIME/'cifrar.mjs',CTL/(slug+'-publica.gpg')],
                           stdin=sp.PIPE,stdout=sp.PIPE,stderr=sp.DEVNULL)
    def seal(self,data):
        self.proc.stdin.write(struct.pack('>I',len(data)))
        self.proc.stdin.write(data)
        self.proc.stdin.flush()
        size=struct.unpack('>I',self.proc.stdout.read(4))[0]
        require(0<size<=151000000)
        out=self.proc.stdout.read(size)
        require(len(out)==size)
        return out
    def close(self):
        self.proc.stdin.close()
        self.proc.stdout.close()
        require(self.proc.wait(timeout=20)==0)

def database(slug,project,targets,cipher):
    stamp=datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%SZ')
    paths=dirs(targets,slug,'base-'+stamp)
    con,res=request(project,'datos')
    index={}
    end=None
    try:
        for line in res:
            require(end is None and len(line)<100000000)
            obj=json.loads(line)
            tag=obj['tag']
            if tag=='fin':
                end=obj
                break
            want=['definiciones','inventario'][len(index)] if len(index)<2 else f'lote-{len(index)-2:04d}'
            require(tag==want)
            blob=base64.b64decode(obj['paquete'],validate=True)
            index[tag]=publish(paths,tag+'.gpg',blob)
    finally:
        con.close()
    require(end and end['proyecto']==project and end['lotes']==len(index)-2 and
            end['lotes']>0 and end['tablas']>0 and end['version']==1,'Corte incompleto')
    final=cipher.seal(encode(dict(corte=stamp,resumen=end,huellas=index)))
    publish(paths,'fin.gpg',final)
    return dict(corte=stamp,tablas=end['tablas'],filas=end['total'],lotes=end['lotes'],discos=len(paths))
