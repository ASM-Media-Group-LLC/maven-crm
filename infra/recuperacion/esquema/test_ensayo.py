"""Comprobaciones locales del paquete. No requieren acceso a Docker."""
from pathlib import Path
import hashlib
import os
import tempfile
import unittest
from unittest.mock import patch
import ensayo as e


class Prueba(unittest.TestCase):
    def test_saneamiento(self):
        dato = "a1234567-1234-1234-1234-123456789999"
        sql = "-- anotación\nselect cron.schedule('x','*',''); select net.http_post('https://ejemplo.org');"
        sql += "select '" + dato + "', 'demo@ejemplo.org', 'eyJinventado.abcdef.abcdef';"
        limpio = e.sanear("prueba.sql", sql)
        for original in ("cron.schedule", "net.http_post", dato, "ejemplo.org", "eyJinventado", "anotación"):
            self.assertNotIn(original, limpio)
        self.assertIn("maven_ensayo.schedule", limpio)

    def test_rechaza_otros_destinos(self):
        for sql in ("\\connect empresa", "COPY nombre FROM STDIN;", "CREATE DATABASE fuera;",
                    "select dblink_connect('remoto')", "select cron.schedule('a','b','c')",
                    "select net.http_post('https://externo.org')", "BEGIN;"):
            with self.subTest(sql=sql), self.assertRaises(ValueError):
                e.comprobar(sql)

    def test_aislamiento(self):
        info = {"Id": "id", "Config": {"Labels": {"maven.ensayo": "esquema"}},
                "HostConfig": {"NetworkMode": "none"}, "State": {"Running": True},
                "NetworkSettings": {"Networks": {"none": {}}}, "Mounts": []}
        self.assertEqual(e.validar(info), "id")
        for cambio in ({"Config": {"Labels": {}}}, {"State": {"Running": False}},
                       {"Mounts": [{"Type": "volume"}]}, {"Mounts": [{"Type": "bind"}]},
                       {"NetworkSettings": {"Networks": {"bridge": {}}}},
                       {"HostConfig": {"NetworkMode": "host"}},
                       {"HostConfig": {"NetworkMode": "none", "Privileged": True}},
                       {"HostConfig": {"NetworkMode": "none", "PortBindings": {"5432": []}}}):
            with self.subTest(cambio=cambio), self.assertRaises(ValueError):
                e.validar({**info, **cambio})
        with patch.dict(os.environ, {"DOCKER_HOST": "ssh://remoto"}), self.assertRaises(ValueError):
            e.ensayar("local", b"", "postgres")

    def test_no_sobrescribe_ni_acepta_paquete_modificado(self):
        with tempfile.TemporaryDirectory() as carpeta:
            archivo = Path(carpeta) / "prueba.sql"
            e.guardar(archivo, b"invalido")
            with self.assertRaises(FileExistsError):
                e.guardar(archivo, b"otro")
            with patch("sys.argv", ["ensayo", "probar", "--sql", str(archivo), "--contenedor", "x"]), \
                    patch("ensayo.subprocess.check_output") as llamada, self.assertRaises(ValueError):
                e.main()
            llamada.assert_not_called()

    def test_compatibilidad_con_tablas_incompletas(self):
        sql = (e.AQUI / "compatibilidad.sql").read_text()
        for tabla, columnas in e.re.findall(
                r"CREATE TABLE IF NOT EXISTS ((?:auth|realtime|storage)\.\w+) \((.*?)\);", sql, e.re.S):
            alter = sql.split("ALTER TABLE " + tabla + "\n")[1].split(";")[0]
            for campo in columnas.split(","):
                self.assertIn("ADD COLUMN IF NOT EXISTS " + campo.strip().replace(" primary key", ""), alter)

    def test_error_antes_que_aviso(self):
        error = "psql:<stdin>:11: NOTICE: aviso\npsql:<stdin>:25: ERROR: function auth.jwt() does not exist"
        datos = b"BEGIN;\n-- PASO esquema.sql\n"
        detalle = e.diagnostico(datos, error)
        self.assertIn("esquema.sql, línea 25", detalle)
        self.assertIn("auth.jwt()", detalle)
        self.assertNotIn("aviso", detalle)

    def test_fuentes_reales_y_orden(self):
        repo = Path.cwd()
        fuentes = e.fuentes(repo)
        self.assertEqual(len(fuentes), 145)
        self.assertEqual(len(set(f.name[:14] for f in fuentes[2:])), 136)
        for parcial in (False, True):
            paquete = e.generar(repo, parcial)
            self.assertIn(hashlib.sha256(paquete.encode()).hexdigest(), e.PERMITIDAS)
            self.assertEqual(paquete.count("-- PASO "), 148 + int(parcial))
            self.assertTrue(paquete.startswith("BEGIN;\n"))
            self.assertEqual(paquete.count("\nBEGIN;\n"), 0)
            self.assertEqual(paquete.count("\nCOMMIT;\n"), 1)
            self.assertIn("REVOKE ALL ON FUNCTION auth.jwt()", paquete)
            self.assertEqual(paquete.count("RESET ALL;"), paquete.count("-- PASO "))
            self.assertNotIn("create temp table _sup ", paquete)
            self.assertNotIn("cron.schedule(", paquete)
            self.assertNotIn("net.http_post(", paquete)
            self.assertNotRegex(paquete, e.JWT)
            self.assertNotRegex(paquete, e.ORIGEN)
            self.assertEqual("-- PASO simulaciones_parciales" in paquete, parcial)
            self.assertEqual(paquete.count("CREATE TABLE IF NOT EXISTS \"public\"."), 413)
            self.assertLess(paquete.index("-- PASO esquema.sql"), paquete.index("-- PASO extras.sql"))
            self.assertEqual(paquete.count("-- PASO 20261119140000_"), 2)
            pasos = [l[8:] for l in paquete.splitlines() if l.startswith("-- PASO ")]
            self.assertEqual(pasos[pasos.index("20261123061204_posiciones_personas_revision.sql") - 1],
                             "empresa_ficticia")
            self.assertIn("Identifica la empresa de las posiciones existentes", paquete)
            self.assertIn("'empresas_ficticias', 1", paquete)


if __name__ == "__main__":
    unittest.main()
