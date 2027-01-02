"""Crea una única copia cifrada del material de recuperación del dueño."""
import io
import json
import os
from pathlib import Path
import secrets
import subprocess as sp
import sys
import tarfile
import tempfile
from replicar import sha, send

GPG='/opt/homebrew/bin/gpg'
ROOT=Path.home()/'Respaldos-ASM/Proyectos'
STAMP='custodia-v1'
NAME='llaves-recuperacion-v1.tar.gpg'
PAPER=Path.home()/'Library/Application Support/Respaldos-ASM/Custodia/Recuperacion-privada.txt'

def block(files):
    buf=io.BytesIO()
    with tarfile.open(fileobj=buf,mode='w') as archive:
        for k,v in sorted(files.items()):
            item=tarfile.TarInfo(k)
            item.mode=0o600
            item.size=len(v)
            archive.addfile(item,io.BytesIO(v))
    return buf.getvalue()

def crypt(folder, secret, payload, encrypt):
    r,w=os.pipe()
    try:
        os.write(w,secret.encode()+b'\n')
    finally:
        os.close(w)
    try:
        args=[GPG,'--no-options','--homedir',folder,'--batch','--pinentry-mode','loopback',
              '--passphrase-fd',str(r),'--no-symkey-cache','--output','-']
        args+=['--symmetric','--cipher-algo','AES256','--s2k-mode','3','--s2k-count','65011712'] if encrypt else ['--decrypt']
        return sp.run(args,pass_fds=(r,),input=payload,capture_output=True,check=True).stdout
    finally:
        os.close(r)

def main(path):
    folders=['Llaves-respaldo','llave-maven']
    files={folder+'/'+p.name:p.read_bytes() for folder in folders for p in (path/folder).glob('*.gpg')
           if p.is_file() and not p.is_symlink() and not p.stat().st_mode&0o077}
    refs=json.loads((ROOT/'.control/referencias.json').read_text())
    expected={'Llaves-respaldo/'+s+'-tablas.gpg' for s in refs}|{'llave-maven/maven-secreta.gpg'}
    expected.update('Llaves-respaldo/'+s+'.gpg' for s in refs if s!='maven')
    if not expected<=files.keys() or not all(files.values()):
        sys.exit('Faltan llaves. Revisar inventario')
    files['sellos-iniciales.json']=(ROOT/'.control/sellos-1-enero.json').read_bytes()
    files['proyectos.json']=json.dumps(refs).encode()
    data=block(files)
    target=ROOT/'emergencia'/STAMP
    target.mkdir(mode=0o700,parents=True,exist_ok=True)
    dest=target/NAME
    PAPER.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    if not PAPER.exists() and not dest.exists():
        secret=secrets.token_hex(32)
        with PAPER.open('x') as f:
            f.write('RECUPERACIÓN PRIVADA · SOLO PARA EL DUEÑO\n\n'+secret+'\n\n')
            f.write('Guarda esta hoja fuera de esta Mac en un lugar protegido. No la subas al NAS, a Git ni a un chat. Quien tenga esta clave y el paquete podrá leer los respaldos.\n\n')
            f.write('En NAS1 o NAS2 localiza Respaldos-ASM/emergencia/'+STAMP+'/'+NAME+'.\n')
            f.write('Comprueba su huella con SHA-256. En un equipo aislado usa GnuPG para descifrar ese archivo con esta clave. Conserva el contenido extraído únicamente en un disco seguro.\n')
            f.flush()
            os.fsync(f.fileno())
    secret=PAPER.read_text().splitlines()[2]
    with tempfile.TemporaryDirectory() as home:
        try:
            if not dest.exists():
                blob=crypt(home,secret,data,True)
                if crypt(home,secret,blob,False)!=data:
                    raise ValueError('No se pudo validar la custodia')
                with dest.open('xb') as f:
                    f.write(blob)
                    f.flush()
                    os.fsync(f.fileno())
            digest=sha(dest)
            if digest not in PAPER.read_text():
                with PAPER.open('a') as f:
                    f.write('\nHuella SHA-256\n'+digest+'\n')
            volumes=json.loads((ROOT/'.control/proyectos.json').read_text())['volumenes']
            for disk in ('NAS1','NAS2'):
                send(dest,disk,volumes,'emergencia',STAMP,digest)
                remote='/Volumes/'+disk+'/Respaldos-ASM/emergencia/'+STAMP+'/'+NAME
                blob=sp.check_output(['ssh','-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes',
                                      'mini5','cat '+remote],timeout=40)
                if blob!=dest.read_bytes() or crypt(home,secret,blob,False)!=data:
                    raise ValueError('El contenido recuperado difiere')
                print(disk,'custodia recuperada y validada',flush=True)
        finally:
            sp.run(['/opt/homebrew/bin/gpgconf','--homedir',home,'--kill','all'],stderr=sp.DEVNULL)

if __name__=='__main__':
    os.umask(0o077)
    main(Path(sys.argv[1]))
