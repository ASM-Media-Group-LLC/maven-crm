"""Instalador local de la tarea de usuario. No modifica otras tareas."""
import os
from pathlib import Path
import plistlib
import subprocess as sp
import shutil
import sys

NAME = 'me.asmtech.respaldos-proyectos'
HOME = Path.home()
CONTROL = HOME/'Respaldos-ASM/Proyectos/.control'
RUNTIME = HOME/'Library/Application Support/Respaldos-ASM'
PLIST = HOME/'Library/LaunchAgents'/(NAME+'.plist')
TARGET = f'gui/{os.getuid()}'

def install():
    os.umask(0o077)
    RUNTIME.mkdir(mode=0o700, parents=True, exist_ok=True)
    (RUNTIME/'modulos').mkdir(exist_ok=True,mode=0o700)
    if not (RUNTIME/'firmar').is_file():
        sp.run(['xcrun','swiftc','-suppress-warnings','-module-cache-path',str(RUNTIME/'modulos'),
                '-o',str(RUNTIME/'firmar'), 'firmar.swift'], check=True)
    for name in ('continuidad.py','respaldar.py','objetos.py','bloques.py','cifrar.mjs','vencimiento.py'):
        if Path(name).is_file():
            shutil.copyfile(name,RUNTIME/(name+'.nuevo'))
            os.replace(RUNTIME/(name+'.nuevo'),RUNTIME/name)
    conf = dict(Label=NAME, ProgramArguments=['/usr/bin/caffeinate','-i','/opt/homebrew/bin/python3',
          '-B','-E','-s',str(RUNTIME/'continuidad.py')],WorkingDirectory=str(RUNTIME),RunAtLoad=True,
          StartCalendarInterval=[dict(Hour=h,Minute=15) for h in (0,6,12,18)],
          EnvironmentVariables=dict(PATH='/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin'),
          StandardOutPath=str(CONTROL/'tarea.log'), StandardErrorPath=str(CONTROL/'avisos.log'),
          ProcessType='Background',Umask=0o077,ThrottleInterval=60)
    register(PLIST,conf)
    retention='me.asmtech.caducidad-argos'
    job=dict(Label=retention,ProgramArguments=['/opt/homebrew/bin/python3','-B','-E','-s',str(RUNTIME/'vencimiento.py')],
             WorkingDirectory=str(RUNTIME),RunAtLoad=True,StartInterval=300,
             StandardErrorPath=str(CONTROL/'avisos-caducidad.log'),ProcessType='Background',Umask=0o077)
    register(PLIST.parent/(retention+'.plist'),job)

def register(path,conf):
    if path.exists():
        if plistlib.loads(path.read_bytes())!=conf:
            sys.exit('Existe otra configuración. Revisar antes de cambiarla.')
    else:
        with path.open('xb') as f:
            plistlib.dump(conf,f)
    sp.run(['plutil','-lint',str(path)],check=True)
    if sp.run(['launchctl','print',TARGET+'/'+conf['Label']],capture_output=True).returncode:
        sp.run(['launchctl','bootstrap',TARGET,str(path)],check=True)

if __name__=='__main__':
    install()
