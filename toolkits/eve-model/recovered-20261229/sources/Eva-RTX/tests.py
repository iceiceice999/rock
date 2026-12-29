"""Offline sanity tests, using no user files or GPU. python -B tests.py"""
import json, os, tempfile
from pathlib import Path
from unittest import TestCase, main
from unittest.mock import patch
import io,hashlib
from corpus import ROOT, load_data, encode, validate_plan
from get_model import fetch
from train import activate
from mac.chat import fit

class Stream(io.BytesIO):
    status=200
    headers={}

class Tests(TestCase):
    def test_data(self):
        d=load_data()
        self.assertEqual([len(d['train']),len(d['eval'])],[136,22])
        self.assertTrue(all(any(x['mode']==m for x in d[split]) for m in ['chat','design'] for split in d))
    def test_invalid_plan(self):
        e=next(e for e in load_data()['train'] if e['mode']=='design')
        for k,v in [('needs','previous'),('keyword','missing word'),('work','provider'),('goal','')]:
            a=json.loads(e['assistant'])
            a['agents'][0][k]=v
            with self.assertRaises(ValueError): validate_plan(e['user'],json.dumps(a))
    def test_response_only(self):
        class Token:
            eos_token_id=5
            def apply_chat_template(self,*a,**kw): return [1,2,3]
            def encode(self,*a,**kw): return [4]
        item=load_data()['train'][0]
        enc=encode(Token(),item)
        self.assertEqual(enc['labels'],[-100,-100,-100,4,5])
        with self.assertRaises(ValueError): encode(Token(),item,4)
    def test_integrity(self):
        b=b'123456789'
        meta={'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'safe'
            with patch('urllib.request.urlopen',return_value=Stream(b)): fetch(p,meta)
            self.assertEqual(p.read_bytes(),b)
            p.write_bytes(b'prior')
            with self.assertRaises(RuntimeError): fetch(p,meta)
            self.assertEqual(p.read_bytes(),b'prior')
    def test_partial(self):
        b=b'123456789'
        meta={'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'safe'
            (Path(d)/'safe.part').write_bytes(b[:3])
            stream=Stream(b[3:])
            stream.status=206
            stream.headers={'Content-Range':'bytes 3-8/9'}
            with patch('urllib.request.urlopen',return_value=stream): fetch(p,meta)
            self.assertEqual(p.read_bytes(),b)
    def test_pointer(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'runs'/'new'
            p.mkdir(parents=True)
            activate(Path(d),p)
            self.assertEqual((p.parent/'LATEST.txt').read_text().strip(),'new')
    def test_mac_bounds(self):
        class Fake:
            def apply_chat_template(self,msgs,**opts): return [1]*sum(len(m['content']) for m in msgs)
        self.assertEqual(len(fit(Fake(),'s',[('u','a')]*8,'q')[1]),4)
        self.assertEqual(fit(Fake(),'s',[],'q'*5000),(None,[]))

if __name__=='__main__': main()
