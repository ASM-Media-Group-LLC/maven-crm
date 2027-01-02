"""Completa en el disco que regresó los archivos cifrados con sello previo."""
from respaldar import DISKS,dirs,volumes,private,hashfile,publish,require
import time
import sys
import json
from respaldar import CTL
import os
import re
from pathlib import Path

def mirror(slug,targets,seen):
    require(set(targets)==set(DISKS),'Faltan discos')
    count=0
    for disk,root in targets.items():
        path=root/slug
        for folder in path.iterdir():
            if not re.fullmatch('objetos-v1-[a-f0-9]{2}|argos30-[0-9]{8}',folder.name):
                continue
            out=dirs(targets,slug,folder.name)
            for seal in folder.glob('*.gpg.sha256'):
                name=seal.name.removesuffix('.sha256')
                require(re.fullmatch(r'([0-9]{10}-)?[a-f0-9]{64}[.]gpg',name),'Archivo inesperado')
                if name in seen:continue
                f=private(folder/name)
                h=hashfile(f)
                require(private(seal).read_text()==h+'  '+name+'\n','Archivo dañado')
                if any(not (p/seal.name).is_file() or not (p/name).is_file() for p in out):
                    require(publish(out,name,f.read_bytes())==h)
                else:
                    for p in out:
                        require(hashfile(private(p/name))==h and private(p/seal.name).read_text()==h+'  '+name+'\n')
                count+=1
                seen.add(name)
    return count

if __name__=='__main__':
    os.umask(0o077)
    checked=set()
    slugs=json.loads((CTL/'referencias.json').read_text())
    target=int(sys.argv[1]) if len(sys.argv)>1 else 0
    for i in range(90 if target else 1):
        targets=volumes()
        if len(targets)==2:
            for slug in slugs:
                mirror(slug,targets,checked)
        print('Cotejados en ambos discos',len(checked),flush=True)
        if len(checked)>=target:break
        time.sleep(20)
    if len(targets)!=2 or len(checked)<target:raise SystemExit(1)
