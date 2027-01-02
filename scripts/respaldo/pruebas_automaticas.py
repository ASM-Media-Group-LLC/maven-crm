"""Pruebas locales con rutas temporales y sin tocar las bases."""
import unittest
import tempfile
from pathlib import Path
from unittest.mock import patch
import datetime as dt
import os

from objetos import retention,previous,portions,paths_for,fetch
from respaldar import publish,atomic,private,require
from vencimiento import due,expire

class Controles(unittest.TestCase):
    def setUp(self):
        self.t=tempfile.TemporaryDirectory()
        self.addCleanup(self.t.cleanup)
        self.root=Path(self.t.name)
        self.paths=[self.root/'a',self.root/'b']
        for p in self.paths: p.mkdir(mode=0o700)
        self.data=bytes([193])+os.urandom(128)
        self.row=dict(bucket_id='monitor-capturas',created_at='2026-12-31T13:01:03+00:00')
    def test_limite(self):
        d=retention('maven',self.row)
        self.assertEqual(d,int(dt.datetime.fromisoformat('2027-01-30T13:01:03+00:00').timestamp()))
        f=str(d)+'-'+'a'*64+'.gpg'
        self.assertFalse(due('argos30-20270130',f,d-1))
        self.assertTrue(due('argos30-20270130',f,d))
        self.assertFalse(due('argos30-20270131',f,d+100000))
        self.assertFalse(due('objetos-v1-a0',f,d+100000))
    def test_exclusiones(self):
        self.assertIsNone(retention('blu',self.row))
        self.assertIsNone(retention('maven',{**self.row,'bucket_id':'chat-files'}))
        self.assertIsNone(retention('maven',{**self.row,'created_at':'2026-11-10T12:00:11Z'}))
    def test_vence_solo_lo_autorizado(self):
        d=retention('maven',self.row)
        expired=str(d)+'-'+'a'*64+'.gpg'
        future=str(d+1)+'-'+'b'*64+'.gpg'
        folder=self.root/'maven'/'argos30-20270130'
        folder.mkdir(parents=True)
        publish([folder],expired,self.data)
        publish([folder],future,self.data)
        (folder/'otro.gpg').write_bytes(self.data)
        with patch('vencimiento.dirs',return_value=[folder]):
            self.assertEqual(expire({'NAS1':self.root},d),1)
        self.assertFalse((folder/expired).exists())
        self.assertTrue((folder/future).exists())
        self.assertTrue((folder/'otro.gpg').exists())
    def test_lotes(self):
        import bloques
        d=retention('maven',self.row)
        h=bloques.digest(self.data)
        rows=[(str(i)*64,d+i,h,self.data) for i in range(3)]
        bloques.save(self.paths,rows)
        bloques.save(self.paths,rows)
        self.assertEqual(bloques.read_all(self.paths),3)
        self.assertEqual(len(bloques.index(self.paths)),3)
        self.assertEqual(bloques.remove_expired(self.paths,d),2)
        self.assertEqual(bloques.read_all(self.paths),2)
        self.assertEqual(bloques.get(self.paths[0],'1'*64,d+1,h),self.data)
    def test_lote_modificado(self):
        import bloques
        d=retention('maven',self.row)
        h=bloques.digest(self.data)
        with self.assertRaises(ValueError):
            bloques.save(self.paths,[('1'*64,d,h,self.data+b'a')])
    def test_dos_copias_anteriores(self):
        import objetos
        s='maven'
        key='b'*64
        folder='argos30-20270130'
        for parent in self.paths:
            target=parent/s/folder
            target.mkdir(parents=True)
            publish([target],'1801290000-'+key+'.gpg',self.data)
        self.assertEqual(objetos.inventory(dict(enumerate(self.paths)),s,True),{(folder,key+'.gpg')})
    def test_reanudar_capturas(self):
        import objetos,bloques
        entries={str(i):dict(self.row,id=str(i),name='x',version='v',updated_at='z',bytes=5,etag='d') for i in range(726)}
        class C:
            def seal(self,b): return bytes([193])+b*20
        def links(p,action,ids): return [{'id':i} for i in ids]
        with patch('objetos.list_objects',return_value=entries),patch('objetos.inventory',return_value=set()),patch(
                'objetos.control',side_effect=links),patch('objetos.time.time',return_value=1798858893),patch(
                'objetos.fetch',return_value=b'prueba') as transfer,patch('objetos.bloques.paths',return_value=self.paths):
            for k in range(2):
                res=objetos.objects('maven','simulado',{},C(),True)
                self.assertEqual(res['copiados'],len(entries))
                self.assertEqual(res['pendientes'],0)
                self.assertEqual(transfer.call_count,len(entries))
                self.assertEqual(bloques.read_all(self.paths),len(entries))
    def test_no_sobrescribe(self):
        publish(self.paths,'x.gpg',self.data)
        with self.assertRaises(ValueError):publish(self.paths,'x.gpg',self.data+b'a')
        self.assertEqual((self.paths[0]/'x.gpg').read_bytes(),self.data)
    def test_segundo_disco(self):
        publish(self.paths[:1],'x.gpg',self.data)
        self.assertTrue(previous(self.paths,'x.gpg'))
        self.assertEqual((self.paths[1]/'x.gpg').read_bytes(),self.data)
    def test_alterado(self):
        publish(self.paths,'x.gpg',self.data)
        (self.paths[0]/'x.gpg').write_bytes(self.data+b'x')
        with self.assertRaises(ValueError):previous(self.paths,'x.gpg')
    def test_no_publicar_texto(self):
        with self.assertRaises(ValueError):publish(self.paths,'x.gpg',b'a'*128)
    def test_evitar_enlaces(self):
        (self.root/'a1').symlink_to(self.root/'a2')
        (self.root/'a2').write_bytes(self.data)
        with self.assertRaises(ValueError):private(self.root/'a1')
    def test_limites(self):
        batch=list(portions([dict(bucket_id='a',bytes=100)]*61+[dict(bucket_id='b',bytes=69000000)]*2))
        self.assertEqual([len(i) for i in batch],[60,1,1,1])
    def test_ignora_destino_externo(self):
        item=dict(bucket_id='a',name='p',id='x',version='v')
        with self.assertRaises(ValueError):fetch(('a',item,dict(item,url='https://otro.example/object/sign/a/p?x=1')))
    def test_rechaza_version_distinta(self):
        item=dict(bucket_id='a',name='p',id='x',version='v')
        with self.assertRaises(ValueError):fetch(('a',item,dict(item,url='/object/sign/a/p?x=1',version='w')))

if __name__=='__main__':
    os.umask(0o077)
    unittest.main()
