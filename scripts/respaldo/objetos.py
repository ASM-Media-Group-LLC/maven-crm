"""Copias de objetos privados. Los enlaces solo se usan en memoria y caducan."""
import datetime as dt
import threading
import bloques
from respaldar import (require,private,encode,atomic,dirs,control,digest,hashfile,publish,Cipher,DAY,
                        CTL,ThreadPoolExecutor,http,os,json,re,time,Path,urllib)
from urllib.parse import quote,urlsplit,unquote

EMPTY='00000000-0000-0000-0000-000000000000'
POOL=threading.local()
TAG='argos30-'
START=dt.datetime.fromisoformat('2026-12-30T00:00:00-05:00').timestamp()

def retention(slug,row):
    at=dt.datetime.fromisoformat(row['created_at'])
    require(at.tzinfo is not None)
    if slug=='maven' and row['bucket_id']=='monitor-capturas' and at.timestamp()>=START:
        return int(at.timestamp()+0.999999)+30*DAY
    return None

def identity(slug,row):
    return digest(encode([slug,row['bucket_id'],row['name'],row['id'],row['version'],row['updated_at'],row['bytes'],row['etag']]))

def paths_for(slug,row,targets):
    expiry=retention(slug,row)
    ident=identity(slug,row)
    day=dt.datetime.fromtimestamp(expiry,tz=dt.timezone.utc).strftime('%Y%m%d') if expiry else ''
    label=(TAG+day) if expiry else 'objetos-v1-'+ident[:2]
    name=(str(expiry)+'-' if expiry else '')+ident+'.gpg'
    return dirs(targets,slug,label),name

def previous(paths,name):
    h=None
    clean=None
    for folder in paths:
        f=folder/name
        if not f.exists(): continue
        candidate=hashfile(private(f))
        seal=folder/(name+'.sha256')
        if not seal.exists():
            # Una copia interrumpida sin su sello se revisa sin sobrescribirla.
            raise ValueError('Archivo previo sin sello')
        require(private(seal).read_text()==candidate+"  "+name+"\n",'Sello de objeto incorrecto')
        require(h is None or h==candidate,'Los discos difieren')
        h=candidate
        clean=f
    if clean and any(not (d/name).is_file() or not (d/(name+'.sha256')).exists() for d in paths):
        require(h==publish(paths,name,clean.read_bytes()))
    return h

def list_objects(project):
    info={}
    after=EMPTY
    while True:
        rows=control(project,'lista',desde=after)
        require(isinstance(rows,list) and len(rows)<=500)
        for row in rows:
            require(after<row['id'] and row['id'] not in info and row['version'] and
                    row['bytes'] is not None and 0<=int(row['bytes'])<=145000000)
            after=row['id']
            info[after]=row
        if len(rows)<500: return info

def fetch(task):
    project,item,link=task
    require(link['id']==item['id'] and item['version']==link['version'])
    url=urlsplit(link['url'])
    require(not url.scheme and not url.netloc and not url.fragment and url.query and
            unquote(url.path)=='/object/sign/'+item['bucket_id']+'/'+item['name'],'Enlace de otro objeto')
    dest='/storage/v1'+quote(url.path,safe="/%:@-_.!~*'()")+'?'+url.query
    size=int(item['bytes'])
    host=project+'.supabase.co'
    for attempt in range(3):
        try:
            conn=getattr(POOL,'conn',None)
            if conn is None or conn.host!=host:
                conn=POOL.conn=http.client.HTTPSConnection(host,timeout=70)
            conn.request('GET',dest,headers={'Accept-Encoding':'identity'})
            reply=conn.getresponse()
            if reply.status!=200:
                raise ConnectionError('HTTP '+str(reply.status))
            if item.get('etag') and reply.getheader('etag'):
                require(item['etag'].strip('"')==reply.getheader('etag').removeprefix('W/').strip('"'),'Versión diferente')
            raw=reply.read(size+1)
            require(len(raw)==size,'Tamaño de objeto diferente')
            meta=encode(dict(version=1,contenido_sha256=digest(raw),objeto=item))
            return meta+b'\n'+raw
        except Exception:
            if getattr(POOL,'conn',None):
                POOL.conn.close()
                POOL.conn=None
            if attempt==2: raise
            time.sleep(2**attempt)

def portions(rows):
    part=[]
    size=0
    for row in rows:
        length=int(row['bytes'])
        if part and (part[-1]['bucket_id']!=row['bucket_id'] or len(part)>=60 or size+length>70000000):
            yield part
            size=0
            part=[]
        size+=length
        part.append(row)
    if part: yield part

def describe_error(e):
    if type(e) in (ConnectionError,ValueError) and re.fullmatch(r'HTTP [0-9]{3}|Tamaño de objeto diferente|Versión diferente|Enlace de otro objeto',str(e)):
        return str(e)
    return type(e).__name__

def inventory(targets,slug,captures):
    # Los pares con huella se cotejan al publicar. La revisión profunda está en cotejar.py.
    names=[]
    for disk in targets.values():
        pairs=set()
        for folder in (disk/slug).glob('argos30-*' if captures else 'objetos-v1-*'):
            if not re.fullmatch('argos30-[0-9]{8}|objetos-v1-[0-9a-f]{2}',folder.name):continue
            require(not folder.is_symlink() and folder.is_dir())
            with os.scandir(folder) as it:
                files={e.name for e in it if e.is_file(follow_symlinks=False)}
            pairs.update((folder.name,name.split('-')[-1]) for name in files
                         if name.endswith('.gpg') and name+'.sha256' in files)
        names.append(pairs)
    return set.intersection(*names)

def objects(slug,project,targets,cipher,captures):
    info=list_objects(project)
    rows=sorted((r for r in info.values() if bool(retention(slug,r))==captures),
                key=lambda r:(r['bucket_id'],r['id']))
    stored=inventory(targets,slug,captures)
    roots=bloques.paths(targets) if captures else []
    recorded=bloques.index(roots) if captures else {}
    ok=0
    total=0
    missing=[]
    failures=[]
    expired=0
    for row in rows:
        deadline=retention(slug,row)
        if deadline and time.time()>=deadline:
            expired+=1
            continue
        try:
            key=identity(slug,row)
            label='argos30-'+bloques.date_key(deadline) if deadline else 'objetos-v1-'+key[:2]
            exists=(label,key+'.gpg') in stored
            if deadline and key in recorded:
                exp,h,hits=recorded[key]
                require(exp==deadline)
                if len(hits)!=len(roots):
                    data=bloques.get(hits[0],key,exp,h)
                    bloques.save([d for d in roots if d not in hits],[(key,exp,h,data)])
                exists=True
            if not exists:
                if not captures:
                    paths,name=paths_for(slug,row,targets)
                    exists=bool(previous(paths,name))
            if exists:
                ok+=1
                total+=int(row['bytes'])
            else: missing.append(row)
        except Exception as exc:
            failures.append(describe_error(exc))
    print('Pendientes al iniciar',slug,len(missing),'capturas' if captures else 'archivos',flush=True)
    last=0
    # Escribir juntos los objetos del mismo día de vencimiento. Acotar la memoria
    # sin cambiar el vencimiento de cada captura ni el tamaño de solicitud.
    if captures:
        missing.sort(key=lambda r:(retention(slug,r),r['id']))
    records=[]
    buffered=0
    def commit_pending():
        if not records:return (0,0)
        bloques.save(roots,[r[:4] for r in records])
        n,b=len(records),sum(r[-1] for r in records)
        records.clear()
        return n,b
    with ThreadPoolExecutor(max_workers=8) as pool, ThreadPoolExecutor(max_workers=8) as writers:
        for batch in portions(missing):
            if len(failures)>=120:
                raise RuntimeError('Revisar descarga')
            try:
                links=control(project,'enlaces',ids=[r['id'] for r in batch])
                byid={l['id']:l for l in links}
                require(set(byid)=={r['id'] for r in batch})
            except Exception as e:
                failures.extend([describe_error(e)]*len(batch))
                print(slug,'firmas pendientes',len(batch),failures[-1],flush=True)
                continue
            futures=[pool.submit(fetch,(project,r,byid[r['id']])) for r in batch]
            pending=[]
            for row,future in zip(batch,futures):
                try:
                    data=future.result()
                    encrypted=cipher.seal(data)
                    if captures:
                        if records and (buffered+len(encrypted)>40000000 or len(records)>=360):
                            n,b=commit_pending()
                            ok+=n
                            total+=b
                            buffered=0
                        buffered+=len(encrypted)
                        records.append((identity(slug,row),retention(slug,row),digest(encrypted),encrypted,int(row['bytes'])))
                    else:
                        paths,name=paths_for(slug,row,targets)
                        pending.append((writers.submit(publish,paths,name,encrypted),int(row['bytes'])))
                except Exception as e:
                    failures.append(describe_error(e))
                    if len(failures)<=2: print(slug,'objeto pendiente',failures[-1],flush=True)
            for item,size in pending:
                try:
                    item.result()
                    ok+=1
                    total+=size
                except Exception as e:
                    failures.append(describe_error(e))
            if time.time()-last>=30:
                print(slug,'objetos cotejados',ok,'de',len(rows),'errores',len(failures),flush=True)
                last=time.time()
            del futures
    if records:
        n,b=commit_pending()
        ok+=n
        total+=b
    require(ok+expired+len(failures)==len(rows),'Faltan objetos')
    print('Resultado objetos',slug,ok,len(rows),'errores',len(failures),flush=True)
    return dict(esperados=len(rows),copiados=ok,bytes=total,vencidos=expired,pendientes=len(failures))
