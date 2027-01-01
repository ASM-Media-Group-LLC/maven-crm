"""Respaldo local del historial Git y entrega cifrada en dos volúmenes."""
import fcntl
import json
import os
import re
import subprocess as sp
import sys
import tempfile
from pathlib import Path

from replicar import sha, send


def run(*args):
    return sp.check_output(args, stderr=sp.DEVNULL)


def git_args(repo, *args):
    return ["/usr/bin/git", "-C", str(repo), *args]


def version(repo):
    if run(*git_args(repo, "rev-parse", "--is-shallow-repository")).strip() != b"false":
        raise ValueError("Historial incompleto")
    return run(*git_args(repo, "for-each-ref", "--format=%(objectname) %(refname)",
                         "refs/heads", "refs/remotes/origin", "refs/tags")).splitlines()


def encrypt(control, recipient, command, destination):
    if not re.fullmatch("[A-F0-9]{40,64}", recipient):
        raise ValueError("Destinatario sin identificar")
    with tempfile.NamedTemporaryFile(dir=destination.parent) as tmp:
        with sp.Popen(command, stdout=sp.PIPE, stderr=sp.DEVNULL) as source:
            try:
                result = sp.run(["/opt/homebrew/bin/gpg", "--homedir", str(control/"publico"),
                                 "--batch", "--no-options", "--trust-model", "always",
                                 "--compress-algo", "none", "--encrypt", "-r", recipient],
                                stdin=source.stdout, stdout=tmp, stderr=sp.DEVNULL)
            finally:
                source.stdout.close()
            if result.returncode or source.wait():
                raise RuntimeError("Falló la exportación o el cifrado")
        tmp.flush()
        os.fsync(tmp.fileno())
        if tmp.tell() < 64:
            raise RuntimeError("Copia vacía")
        os.link(tmp.name, destination)


def backup(root, project, repo, volumes, recipient):
    import hashlib
    if not re.fullmatch("[a-z0-9-]+",project) or not (repo/".git").exists():
        raise ValueError("Revisar el proyecto")
    refs=version(repo)
    if not refs:
        raise ValueError("No hay ramas")
    stamp="git-"+hashlib.sha256(b"\n".join(refs)).hexdigest()[:24]
    target=root/project/stamp
    target.mkdir(parents=True, exist_ok=True, mode=0o700)
    path=target/"codigo.bundle.gpg"
    seal=target/"SHA256SUMS"
    if not path.exists():
        # Un paquete con todas las ramas locales, etiquetas y referencias conocidas de origin.
        encrypt(root/".control", recipient, git_args(repo, "bundle","create","-",
                                                    "--branches","--remotes=origin","--tags"), path)
        if version(repo)!=refs:
            raise RuntimeError("Las ramas cambiaron durante la copia. Revisar este corte.")
        with seal.open("x") as f:
            f.write(sha(path)+"  "+path.name+"\n")
    digest=sha(path)
    if seal.read_text()!=digest+"  "+path.name+"\n":
        raise RuntimeError("Copia local sin verificar")
    print(project, "local",path.stat().st_size,flush=True)
    failed=[]
    for disk in ("NAS1","NAS2"):
        try:
            send(path,disk,volumes,project,stamp,digest)
            print(project,disk,"verificado",flush=True)
        except Exception as exc:
            failed.append(disk)
            print(project,disk,type(exc).__name__,file=sys.stderr,flush=True)
    if failed:
        raise RuntimeError("Faltan discos verificados")


def main(root):
    control=root/".control"
    config=json.loads((control/"proyectos.json").read_text())
    volumes=config["volumenes"]
    keys=dict(line.split() for line in (control/"huellas").read_text().splitlines())
    errors=[]
    with (control/"codigo.lock").open("a+") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        for project,repo in config["carpetas"].items():
            try:
                backup(root,project,Path(repo),volumes,keys[project])
            except Exception as exc:
                print(project,"pendiente",type(exc).__name__,file=sys.stderr,flush=True)
                errors.append(project)
    if errors:
        raise SystemExit(1)


if __name__ == "__main__":
    os.umask(0o077)
    main(Path(sys.argv[1]))
