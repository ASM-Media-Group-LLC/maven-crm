"""Comprobar una muestra cifrada de cada clase de archivo sin abrirla en pantalla."""
import json
import os
import subprocess as sp
import sys
import tempfile
from pathlib import Path
from validar import require,keyring,opened
from respaldar import digest

def inspect(path,key):
    with keyring([key]) as home:
        with opened(home,path) as stream:
            header=stream.readline(1_000_000)
            meta=json.loads(header)
            data=stream.read()
        require(meta['version']==1 and len(data)==int(meta['objeto']['bytes']),'Longitud diferente')
        require(meta['contenido_sha256']==digest(data),'Contenido alterado')
        return len(data)

if __name__=='__main__':
    os.umask(0o077)
    for project,sub in [('backstage','objetos-v1-'),('maven','objetos-v1-'),('maven','argos30-'),
                        ('lumina','objetos-v1-'),('lets-shoot','objetos-v1-')]:
        for disk in ('NAS1','NAS2'):
            base='/Volumes/'+disk+'/Respaldos-ASM/'+project
            cmd='cd '+base+" && /opt/homebrew/bin/python3 -c \"from pathlib import Path; import sys; f=min((x for x in Path().glob('"+sub+"*/*.gpg') if x.is_file() and not x.is_symlink() and x.stat().st_size>2000),key=lambda x:x.stat().st_size); sys.stdout.buffer.write(f.read_bytes())\""
            with tempfile.TemporaryDirectory() as tmp:
                path=Path(tmp)/'prueba.gpg'
                with path.open('xb') as f:
                    sp.run(['ssh','-T','-o','StrictHostKeyChecking=yes','-o','BatchMode=yes','mini5',cmd],
                           stdout=f,check=True,timeout=90)
                inspect(path,Path(sys.argv[1])/(project+'-tablas.gpg'))
                print(disk,project,sub,'correcto',flush=True)
