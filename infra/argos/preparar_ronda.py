"""Prepara la ronda de Maven a partir del instalador de continuidad.

Uso en el servidor como administrador: python3 preparar_ronda.py ruta/ronda.py > candidato.py
El destino, los archivos de credenciales, la prueba de lectura y el intervalo del
servicio quedan en el servidor. Nunca redirigir sobre el archivo de entrada.
"""
import hashlib
from pathlib import Path
import sys

ORIGINAL = '6570f6bb449d31578b1e4830aba6aa94f89cba47ccec55407ca41dbc00197d73'

REINTENTO = '''
def archivar(inicio):
    resultado = run("argos-al-nas", {})
    if resultado is not None:
        return resultado
    # Un corte al copiar no debe retrasar el siguiente ciclo de dos minutos.
    # Una respuesta completa del servicio confirma que el primer lote terminó.
    if time.monotonic() - inicio >= 55:
        return False
    print("argos-al-nas: reintento de copias pendientes")
    time.sleep(6)
    return run("argos-al-nas", {}, reintento=True) is True
'''

CONDICION = '''        # Las rutas ya confirmadas se excluyen en argos-al-nas. No se repite
        # el análisis ni se reintentan respuestas ambiguas o fallos de validación.
        errores = body.get("errores")
        if (slug == "argos-al-nas" and not reintento and r.status == 200
                and body.get("ok") is False and isinstance(errores, list)
                and errores and all(e == "fallo de copia" for e in errores)):
            return None
'''


def preparar(original):
    if hashlib.sha256(original).hexdigest() != ORIGINAL:
        raise ValueError("La versión instalada cambió. Revisar antes de reemplazar.")
    codigo = original.decode("utf-8")
    for antes, despues in [
        ("def run(slug, data):", "import time\n\ndef run(slug, data, *, reintento=False):"),
        ("timeout=105,", "timeout=40 if reintento else 105,"),
        ("        return r.status==200", CONDICION + "        return r.status==200"),
        ('if __name__==', REINTENTO + '\nif __name__=='),
        ('    ok=run("argos-mirar",{})', '    inicio=time.monotonic()\n    ok=run("argos-mirar",{})'),
        ('    ok=run("argos-al-nas",{}) and ok', '    ok=archivar(inicio) and ok'),
    ]:
        if codigo.count(antes) != 1:
            raise ValueError("No se reconoce la estructura de la ronda.")
        codigo = codigo.replace(antes, despues)
    compile(codigo, "ronda.py", "exec")
    return codigo


if __name__ == "__main__":
    sys.stdout.write(preparar(Path(sys.argv[1]).read_bytes()))
