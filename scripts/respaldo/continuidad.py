"""Puesta en marcha de los accesos locales por proyecto."""
import os
from pathlib import Path
import json
import subprocess as sp
import base64
import re

RUNTIME=Path(__file__).resolve().parent
ROOT=Path.home()/'Respaldos-ASM/Proyectos'
CTL=ROOT/'.control'

def registry():
    refs=json.loads((CTL/'referencias.json').read_text())
    if not refs or len(set(refs.values()))!=len(refs):
        raise ValueError('Revisar lista de proyectos')
    for slug,project in refs.items():
        if not re.fullmatch('[a-z0-9-]+',slug) or not re.fullmatch('[a-z]{20}',project):
            raise ValueError('Proyecto incorrecto')
    return refs

def verify_signature(slug,project):
    pub=CTL/(slug+'-firma.pub')
    known=pub.is_file() and pub.stat().st_size>0
    tool=str(RUNTIME/'firmar')
    key=sp.check_output([tool,'publica' if known else 'crear',project],timeout=15)
    if len(base64.b64decode(key))!=32:
        raise ValueError('Verificar el llavero')
    if not known:
        pub.write_bytes(key)
    if pub.read_bytes()!=key:
        raise ValueError('Cambio de identidad')

from respaldar import Cipher,volumes,database,atomic,encode,fcntl,time,datetime,timezone
from objetos import objects,describe_error

def alert():
    sp.run(['/usr/bin/osascript','-e',
            'display notification "Revisa Estado.txt en Respaldos-ASM de cada disco." with title "Copia pendiente"'],
           capture_output=True,timeout=12)

def report(status,disks):
    lines=['RESPALDOS  /  BACKSTAGE CONTINUIDAD',status['inicio'],
           'Resultado general · '+status['estado'],
           'Discos comprobados · '+str(len(disks))+' de 2','']
    for name,s in status['proyectos'].items():
        lines.append(name.upper())
        if 'base' in s:
            v=s['base']
            lines.append(f"  Base {v['tablas']} tablas, {v['filas']} filas. Corte UTC {v['corte']}")
        for label in ('archivos','capturas'):
            if label in s:
                r=s[label]
                lines.append(f"  {label.capitalize()} · {r['copiados']} de {r['esperados']}, vencidos {r['vencidos']}, pendientes {r['pendientes']}")
        for err in s['pendiente']: lines.append('  REVISAR · '+err)
        lines.append('')
    lines.append('Un corte anterior a 7 horas requiere revisión. Los archivos de Git se conservan aparte.')
    raw=('\n'.join(lines)+'\n').encode()
    atomic(CTL/'estado.json',encode(status),True)
    for v in disks.values():
        try:
            atomic(v/'Estado.txt',raw,True)
        except OSError:
            print('No se pudo escribir el informe del disco',flush=True)

def once():
    projects=registry()
    disks=volumes()
    # La caducidad tiene una tarea independiente. Su fallo no impide respaldar.
    check=CTL/'caducidad.json'
    expiry=json.loads(check.read_text()) if check.exists() else {}
    stale=time.time()-expiry.get('control',0)>1200 or expiry.get('discos')!=2
    status=dict(inicio=datetime.now().astimezone().isoformat(timespec='seconds'),
                discos=len(disks),estado='En curso',proyectos={p:{'pendiente':[]} for p in projects})
    # Un reinicio corto puede reanudar los archivos del mismo corte ya cerrado.
    state=CTL/'estado.json'
    if state.exists():
        old=json.loads(state.read_text())
        started=datetime.fromisoformat(old['inicio']).timestamp()
        if (old.get('estado')=='En curso' and len(disks)==old.get('discos')==2 and
                0<=time.time()-started<1800 and set(projects)==set(old['proyectos'])):
            for name,entry in old['proyectos'].items():
                base=entry.get('base',{})
                stamp=base.get('corte','')
                if re.fullmatch('[0-9]{8}-[0-9]{6}Z',stamp) and all(
                        (disk/name/('base-'+stamp)/'fin.gpg.sha256').is_file() and
                        (disk/name/('base-'+stamp)/'fin.gpg').is_file() for disk in disks.values()):
                    status['proyectos'][name]['base']=base
                    status['inicio']=old['inicio']
    report(status,disks)
    if stale and 'maven' in projects:
        status['proyectos']['maven']['pendiente'].append('Revisar control de vencimientos')
    failed=len(disks)!=2 or stale
    invalid=set()
    for slug,project in projects.items():
        try:
            verify_signature(slug,project)
        except Exception:
            invalid.add(slug)
            failed=True
            status['proyectos'][slug]['pendiente'].append('Revisar la firma en el llavero del equipo')
    for task in ('base','archivos','capturas'):
        for slug,project in projects.items():
            if slug in invalid or (task=='base' and 'base' in status['proyectos'][slug]): continue
            if task=='capturas' and slug!='maven':continue
            s=status['proyectos'][slug]
            try:
                c=Cipher(slug)
                try:
                    if task=='base':
                        s[task]=database(slug,project,disks,c)
                        baseline=CTL/(slug+'-control.json')
                        if baseline.exists():
                            last=json.loads(baseline.read_text())
                            if s[task]['tablas']<last['tablas'] or (last['filas'] and s[task]['filas']==0):
                                s['pendiente'].append('Bajó el número de tablas o la base quedó vacía')
                                failed=True
                        if len(disks)==2 and not s['pendiente']:
                            atomic(baseline,encode(s[task]),True)
                    else:
                        s[task]=objects(slug,project,disks,c,task=='capturas')
                        if s[task]['pendientes']: raise ValueError('Revisar archivos')
                finally: c.close()
            except Exception as exc:
                failed=True
                s['pendiente'].append(task+' · '+describe_error(exc))
            report(status,disks)
    status['estado']='Revisar' if failed else 'Comprobado'
    status['fin']=datetime.now().astimezone().isoformat(timespec='seconds')
    history=CTL/('resultado-'+str(int(time.time()))+'.json')
    atomic(history,encode(status))
    report(status,disks)
    return not failed

if __name__=='__main__':
    os.umask(0o077)
    with (CTL/'ejecucion.lock').open('a+') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        try:
            done=once()
        except Exception as e:
            print('No se completó la copia',type(e).__name__,flush=True)
            done=False
        if not done:
            alert()
            raise SystemExit(1)
