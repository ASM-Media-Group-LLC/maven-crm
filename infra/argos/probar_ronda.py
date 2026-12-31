"""Ensayo sin red, credenciales ni notificaciones. Pasar la ronda original como argumento."""
import json
from pathlib import Path
import sys
from unittest.mock import MagicMock, patch

from preparar_ronda import preparar


def prueba(codigo, resultados, esperados, ok, duracion=12):
    llamadas = []
    conexion = MagicMock()
    conn = conexion.return_value
    def responder(*args, **kwargs):
        llamadas.append(args[1].split("/")[-1])
    conn.request.side_effect = responder
    conn.getresponse.return_value.status = 200
    conn.getresponse.return_value.read.side_effect = [json.dumps(x) for x in resultados]
    with patch("http.client.HTTPSConnection", conexion), patch("time.sleep") as espera, \
            patch("time.monotonic", side_effect=[0, duracion]), patch.object(Path, "read_text", return_value="prueba"):
        try:
            exec(codigo, {"__name__": "__main__"})
        except SystemExit as salida:
            assert salida.code == (0 if ok else 1)
        else:
            raise AssertionError("La ronda debe terminar")
    assert llamadas == ["argos-mirar"] + ["argos-al-nas"] * esperados
    assert espera.call_count == esperados - 1
    if esperados == 2:
        assert conexion.call_args.kwargs["timeout"] == 40


if __name__ == "__main__":
    codigo = preparar(Path(sys.argv[1]).read_bytes())
    bien = {"ok": True}
    corte = {"ok": False, "errores": ["fallo de copia"]}
    prueba(codigo, [bien, bien], 1, True)
    prueba(codigo, [bien, corte, bien], 2, True)
    prueba(codigo, [bien, corte, corte], 2, False)
    prueba(codigo, [bien, corte], 1, False, 75)
    prueba(codigo, [bien, {"ok": False, "errores": ["ruta-invalida"]}], 1, False)
    prueba(codigo, [{"ok": False}, corte, bien], 2, False)
    print("Seis escenarios correctos. Ninguno repitió el análisis.")
