"""Archivos cifrados en lotes de escritura. Vencimiento individual de capturas."""
import datetime as dt
from contextlib import contextmanager
import os
from pathlib import Path
import re
import sqlite3
import time
from respaldar import private, require, digest, dirs, atomic

TABLE="""CREATE TABLE IF NOT EXISTS capturas (
  id TEXT PRIMARY KEY, vence INTEGER NOT NULL, huella TEXT NOT NULL, contenido BLOB NOT NULL
)"""
START=1798606800  # 30 de diciembre de 2026, 00.00 en Bogotá

def date_key(expires):
    return dt.datetime.fromtimestamp(expires,dt.timezone.utc).strftime('%Y%m%d')

@contextmanager
def connect(path,create=False):
    require(re.fullmatch(r'capturas-[0-9]{8}\.sqlite3',path.name),'Nombre de archivo no válido')
    if not path.exists() and create:
        fd=os.open(path,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
        os.close(fd)
    require(private(path).stat().st_nlink==1)
    db=sqlite3.connect(path,timeout=40)
    try:
        db.execute('PRAGMA trusted_schema=OFF')
        db.execute('PRAGMA secure_delete=ON')
        db.execute('PRAGMA synchronous=FULL')
        if create: db.execute(TABLE)
        require(not db.execute("SELECT 1 FROM sqlite_schema WHERE type='trigger'").fetchone())
        with db: yield db
    finally:
        db.close()

def validate(key,expires,h,data):
    require(re.fullmatch('[a-f0-9]{64}',key) and expires>=START+30*86400)
    require(len(data)>64 and data[0] in (132,133,134,193) and digest(data)==h)

def save(paths,records):
    groups={}
    for key,expires,h,data in records:
        validate(key,expires,h,data)
        groups.setdefault(date_key(expires),[]).append((key,expires,h,data))
    for day,rows in groups.items():
        for root in paths:
            file=root/('capturas-'+day+'.sqlite3')
            with connect(file,True) as db:
                db.executemany('INSERT OR IGNORE INTO capturas VALUES(?,?,?,?)',rows)
            # Reabrir, comprobar versión y volver a leer cada bloque publicado.
            with connect(file) as db:
                for key,expires,h,_ in rows:
                    actual=db.execute('SELECT vence,huella,contenido FROM capturas WHERE id=?',(key,)).fetchone()
                    require(actual and actual[:2]==(expires,h),'Conflicto de versión')
                    validate(key,*actual)

def paths(targets):
    return dirs(targets,'maven','argos-bloques')

def index(roots):
    out={}
    for root in roots:
        for f in root.glob('capturas-????????.sqlite3'):
            with connect(f) as db:
                for key,exp,h in db.execute('SELECT id,vence,huella FROM capturas'):
                    require(f.stem=='capturas-'+date_key(exp))
                    require(re.fullmatch('[0-9a-f]{64}',key) and re.fullmatch('[0-9a-f]{64}',h))
                    rec=out.setdefault(key,[exp,h,[]])
                    require(rec[:2]==[exp,h] and root not in rec[2])
                    rec[2].append(root)
    return out

def get(root,key,exp,h):
    with connect(root/('capturas-'+date_key(exp)+'.sqlite3')) as db:
        row=db.execute('SELECT vence,huella,contenido FROM capturas WHERE id=?',(key,)).fetchone()
        require(row and row[:2]==(exp,h))
        validate(key,*row)
        return row[2]

def remove_expired(roots,now):
    count=0
    for root in roots:
        for f in root.glob('capturas-????????.sqlite3'):
            if f.stem>'capturas-'+date_key(now): continue
            with connect(f) as db:
                for key,exp,h,blob in db.execute('SELECT * FROM capturas WHERE vence<=?',(now,)):
                    validate(key,exp,h,blob)
                    require(f.stem=='capturas-'+date_key(exp))
                count+=db.execute('DELETE FROM capturas WHERE vence<=?',(now,)).rowcount
    return count

def read_all(roots):
    info={}
    for root in roots:
        for f in sorted(root.glob('capturas-????????.sqlite3')):
            with connect(f) as db:
                require(db.execute("PRAGMA quick_check").fetchone()==('ok',))
                for key,exp,h,blob in db.execute('SELECT * FROM capturas ORDER BY rowid'):
                    validate(key,exp,h,blob)
                    require(f.stem=='capturas-'+date_key(exp))
                    entry=info.setdefault(key,[exp,h,set()])
                    require(entry[:2]==[exp,h] and root not in entry[2])
                    entry[2].add(root)
    require(all(len(v[2])==len(roots) for v in info.values()))
    return len(info)

def export_one(file,key,folder):
    require(not file.is_symlink() and re.fullmatch('[0-9a-f]{64}',key))
    with connect(file) as db:
        row=db.execute('SELECT vence,huella,contenido FROM capturas WHERE id=?',(key,)).fetchone()
        require(row and file.stem=='capturas-'+date_key(row[0]) and row[0]>time.time())
        validate(key,*row)
    require(folder.is_absolute() and not folder.is_symlink() and not folder.stat().st_mode&0o077)
    atomic(folder/(key+'.gpg'),row[2])
    atomic(folder/(key+'.gpg.sha256'),(row[1]+'  '+key+'.gpg\n').encode())

if __name__=='__main__':
    import sys
    os.umask(0o077)
    if len(sys.argv)==4:
        export_one(Path(sys.argv[1]),sys.argv[2],Path(sys.argv[3]))
    else:
        from respaldar import volumes
        roots=paths(volumes())
        require(len(roots)==2)
        print('Verificados en ambos discos',read_all(roots))
