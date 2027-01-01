"""Prepara consultas de solo lectura para la conexión de respaldo autorizada."""
import argparse
import base64
import json
from pathlib import Path
import re

LIMIT = 5300000


def groups(tables):
    batch, size = [], 0
    for table in tables:
        b, n = table["b"], table["n"]
        split = b > LIMIT and table["pk"] and n > 0
        if batch and (split or size + b > LIMIT or len(batch) >= 55):
            yield batch
            batch, size = [], 0
        if split:
            parts = (b + LIMIT - 1) // LIMIT
            per_page = max(1, n // parts)
            for i in range(parts):
                yield [dict(table,offset=i*per_page,limit=per_page if i+1<parts else None)]
        else:
            batch.append(table)
            size += b
    if batch:
        yield batch


def ident(name):
    return '"'+name.replace('"','""')+'"'


def literal(name):
    return "'"+name.replace("'","''")+"'"


def query(project,batch):
    pieces=[]
    for table in batch:
        schema, name = table["s"],table["t"]
        source = ident(schema)+"."+ident(name)
        offset = int(table.get("offset",0))
        if "offset" in table:
            source+=" order by "+",".join(map(ident, table["pk"]))
            if table["limit"]:
                source+=" limit "+str(int(table["limit"]))
            source+=" offset "+str(offset)
        pieces.append(f"""select json_build_object('esquema',{literal(schema)},
            'tabla',{literal(name)},'inicio',{offset},'filas',coalesce(json_agg(q),'[]'::json),
            'total',count(*)) as parte from (select * from {source}) q""")
    return f"""select json_build_object('proyecto',{literal(project)},'version',1,
        'fecha',statement_timestamp(),'datos',json_agg(partes.parte))
        from ({" union all ".join(pieces)}) partes"""


def encrypted(sql, key):
    # GnuPG exporta la llave PÚBLICA en formato binario. Rechazar una llave secreta.
    if not key or key[0] not in (0x98,0x99,0x9a,0xc6):
        raise ValueError("Se requiere el certificado público")
    encoded = base64.b64encode(key).decode("ascii")
    return f"""select replace(encode(extensions.pgp_pub_encrypt(({sql})::text,
        decode('{encoded}','base64'),'cipher-algo=aes256,compress-algo=2,compress-level=5'),
        'base64'),chr(10),'') as archivo;"""


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("project")
    p.add_argument("public",type=Path)
    p.add_argument("inventory",type=Path)
    p.add_argument("dest",type=Path)
    args=p.parse_args()
    if not re.fullmatch(r"[a-z0-9-]+",args.project):
        p.error("Proyecto incorrecto")
    k=args.public.read_bytes()
    args.dest.mkdir(mode=0o700)
    defs=Path(__file__).with_name("definiciones.sql").read_text()
    (args.dest/"definiciones.sql").write_text(encrypted(defs,k))
    for i,b in enumerate(groups(json.loads(args.inventory.read_text()))):
        (args.dest/f"lote-{i:04}.sql").write_text(encrypted(query(args.project,b),k))
