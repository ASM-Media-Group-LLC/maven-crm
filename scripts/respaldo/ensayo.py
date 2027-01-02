"""Ensayo de lectura desde los volúmenes sin crear una base de producción."""
from pathlib import Path
import io
import json
import os
import re
import shlex
import subprocess as sp
import sys
import tarfile
import tempfile
from validar import opened, keyring, check_tables, require
from replicar import sha

def pull(disk,slug,folder,dest):
    require(disk in ('NAS1','NAS2') and re.fullmatch('[a-z0-9-]+',slug) and re.fullmatch('base-[0-9TZ-]+',folder),'Origen')
    remote='/Volumes/'+disk+'/Respaldos-ASM/'+slug+'/'+folder
    cmd="cd "+shlex.quote(remote)+" && COPYFILE_DISABLE=1 tar -cf - *.gpg *.gpg.sha256"
    with sp.Popen(['ssh','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-T','mini5',cmd],stdout=sp.PIPE) as proc:
        with tarfile.open(fileobj=proc.stdout,mode='r|') as tar:
            for item in tar:
                require(item.isfile() and re.fullmatch(r'[a-z0-9-]+\.gpg(?:\.sha256)?',item.name)
                        and 0<item.size<150000000,'Revisar el paquete')
                with (dest/item.name).open('xb') as f:
                    f.write(tar.extractfile(item).read())
        while proc.stdout.read(65536):pass
        require(proc.wait()==0,'Error de lectura')
    for p in dest.glob('*.gpg'):
        require((dest/(p.name+'.sha256')).read_text()==sha(p)+'  '+p.name+'\n','Huella incorrecta')

def check(disk,slug,folder,key):
    with tempfile.TemporaryDirectory() as d, keyring([key]) as home:
        dest=Path(d)
        pull(disk,slug,folder,dest)
        def read(name):
            with opened(home,dest/(name+'.gpg')) as f:
                return json.load(f)
        end=read('fin')
        require('base-'+end['corte']==folder,'Fecha incorrecta')
        expected=read('inventario')
        defs=read('definiciones')
        require(len(defs['columnas'])>0,'Faltan definiciones')
        lines=[]
        for tag,h in sorted(end['huellas'].items()):
            require(re.fullmatch('definiciones|inventario|lote-[0-9]{4}',tag),'Nombre inválido')
            f=dest/(tag+'.gpg')
            require(sha(f)==h,'Lote modificado')
            if tag.startswith('lote-'):
                lines.append(h+'  '+f.name+'\n')
        require(len(lines)==end['resumen']['lotes'],'Lotes faltantes')
        (dest/'SHA256SUMS').write_text(''.join(lines))
        check_tables(home,dest,slug,expected)
        require(len(expected)==end['resumen']['tablas']
                and sum(t['rows'] for t in expected.values())==end['resumen']['total'],'Total diferente')

if __name__=='__main__':
    os.umask(0o077)
    check(sys.argv[1],sys.argv[2],sys.argv[3],Path(sys.argv[4]))
