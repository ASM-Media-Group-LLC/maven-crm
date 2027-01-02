"""Caducidad exclusiva de copias nuevas de monitor-capturas. Nunca toca su origen."""
import datetime as dt
import os
import re
import time
from pathlib import Path
from objetos import START
from respaldar import DAY,private,hashfile,require,volumes,dirs,CTL,atomic,encode

def due(folder, name, now):
    m=re.fullmatch(r'([0-9]{10})-[a-f0-9]{64}[.]gpg',name)
    if not m: return False
    expiry=int(m.group(1))
    date=dt.datetime.fromtimestamp(expiry,dt.timezone.utc).strftime('%Y%m%d')
    return folder=='argos30-'+date and START+30*DAY<=expiry<=now

def expire(targets,now):
    count=0
    for disk,volume in targets.items():
        for path in (volume/'maven').glob('argos30-*'):
            if not re.fullmatch('argos30-[0-9]{8}',path.name):continue
            if path.name[8:]>dt.datetime.fromtimestamp(now,dt.timezone.utc).strftime('%Y%m%d'):continue
            checked=dirs({disk:volume},'maven',path.name)[0]
            for entry in checked.glob('*.gpg'):
                if not due(checked.name,entry.name,now):continue
                seal=private(checked/(entry.name+'.sha256'))
                signature=hashfile(private(entry))
                require(seal.read_text()==signature+'  '+entry.name+'\n','Revisar huella')
                require(entry.stat().st_nlink==1 and seal.stat().st_nlink==1,'Revisar enlaces')
                entry.unlink()
                seal.unlink()
                count+=1
    return count

if __name__=='__main__':
    os.umask(0o077)
    now=int(time.time())
    targets=volumes()
    import bloques
    removed=expire(targets,now)+bloques.remove_expired(bloques.paths(targets),now)
    atomic(CTL/'caducidad.json',encode(dict(control=now,discos=len(targets),archivos_vencidos=removed)),True)
    if len(targets)!=2:raise SystemExit(1)
