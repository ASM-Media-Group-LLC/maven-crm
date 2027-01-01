import hashlib
import io
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from consultas import groups, encrypted, query, LIMIT
from replicar import send
from validar import collect, check_pack


class TestBackup(unittest.TestCase):
    def test_encrypted_only(self):
        with self.assertRaises(ValueError):
            encrypted("select 1",b"\x95secreto")
        self.assertIn("pgp_pub_encrypt",encrypted("select 1",b"\x99publica"))

    def test_name_quoting(self):
        q=query("demo",[{"s":"public","t":"a'b\"z"}])
        self.assertIn('"public"."a\'b""z"',q)
        self.assertIn("'a''b\"z'",q)

    def test_ranges(self):
        t={"b":2*LIMIT+1,"n":100,"pk":["i"],"s":"public","t":"t"}
        parts=list(groups([t]))
        self.assertEqual([b[0]["offset"] for b in parts],[0,33,66])
        self.assertNotIn("limit",query("demo",parts[-1]))
        self.assertIn('order by "i"',query("demo",parts[-1]))
        self.assertEqual(list(groups([dict(t,pk=None)]))[0][0].get("offset"),None)

    def test_missing_and_duplicate(self):
        def batch(i):
            return dict(proyecto="demo",version=1,datos=[dict(esquema="public",tabla="x",
                    inicio=i,filas=[dict(id=1)],total=1)])
        args=("demo",{},{"public.x":["id"]},{})
        collect(batch(0),*args)
        for b in (batch(1),batch(3),dict(batch(1),proyecto="otra")):
            with self.assertRaises(ValueError):
                collect(b,*args)

    def test_refuse_unsealed_files(self):
        with TemporaryDirectory() as root, patch("replicar.subprocess.Popen") as ssh:
            f=Path(root)/"bad.gpg"
            f.write_bytes(b"texto sin cifrar")
            with self.assertRaises(ValueError):
                send(f,"NAS1",{"NAS1":"A"*36},"maven","hoy",hashlib.sha256(f.read_bytes()).hexdigest())
            ssh.assert_not_called()

    def test_incomplete_bundle(self):
        for header in (b"",b"# v2 git bundle\n-123 depende\n",b"# v2 git bundle\n\n"):
            with self.assertRaises(ValueError):
                check_pack(io.BytesIO(header))


if __name__=="__main__":
    unittest.main()
