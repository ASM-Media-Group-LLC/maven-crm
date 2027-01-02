"""Extrae un único objeto comprobado a una ubicación nueva elegida por el dueño."""
import json
import os
from pathlib import Path
import sys
from validar import require,keyring,opened
from respaldar import digest,hashfile

def recover(path,key,out):
    require(not path.is_symlink() and path.is_file() and path.suffix=='.gpg','Revisar origen')
    require((path.parent/(path.name+'.sha256')).read_text()==hashfile(path)+'  '+path.name+'\n','Sello distinto')
    require(out.is_absolute() and not out.exists() and not out.parent.is_symlink()
            and out.parent.stat().st_mode&0o077==0 and out.parent.stat().st_uid==os.getuid(),
            'Elegir un archivo nuevo en una carpeta privada')
    with keyring([key]) as home, opened(home,path) as f:
        header=json.loads(f.readline(1000000))
        data=f.read(145000001)
    require(header['version']==1 and len(data)==int(header['objeto']['bytes'])
            and digest(data)==header['contenido_sha256'],'Archivo incompleto')
    # El destino nunca se construye a partir de una ruta recibida de Storage.
    with out.open('xb') as dest:
        dest.write(data)
        dest.flush()
        os.fsync(dest.fileno())
    require(hashfile(out)==header['contenido_sha256'],'Fallo al escribir')

if __name__=='__main__':
    os.umask(0o077)
    recover(*map(Path,sys.argv[1:]))
