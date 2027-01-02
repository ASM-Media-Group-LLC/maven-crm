"""Prepara código y ajustes públicos fuera del repositorio. No publica nada."""
import base64
import json
import os
from pathlib import Path
import re
import sys

def prepare(control,slug,out):
    if not re.fullmatch('[a-z0-9-]+',slug): raise ValueError('Nombre no válido')
    project=json.loads((control/'referencias.json').read_text())[slug]
    cert=(control/(slug+'-publica.gpg')).read_bytes()
    pub=(control/'firmasNAS'/(slug+'-firma.pub')).read_text().strip()
    if (not re.fullmatch('[a-z]{20}',project) or len(base64.b64decode(pub,validate=True))!=32
            or cert[0] not in (0x98,0x99,0x9a,0xc6)):
        raise ValueError('Revisar identificador y certificados públicos')
    here=Path(__file__).resolve().parent
    if not out.is_absolute() or any((d/'.git').exists() for d in (out.resolve(),*out.resolve().parents)):
        raise ValueError('Preparar fuera de Git')
    out.mkdir(mode=0o700,parents=True,exist_ok=False)
    cfg=dict(verificador=pub,receptor=base64.b64encode(cert).decode(),
             inventario=(here/'inventario.sql').read_text().strip(),
             estructura=(here/'definiciones.sql').read_text().strip(),alias=slug,proyecto=project)
    (out/'index.ts').write_bytes((here/'lectura.ts').read_bytes())
    (out/'ajustes.ts').write_text('\n'.join('export const '+k+' = '+json.dumps(v,ensure_ascii=False) for k,v in cfg.items()))

if __name__=='__main__':
    os.umask(0o077)
    prepare(Path(sys.argv[1]),sys.argv[2],Path(sys.argv[3]))
