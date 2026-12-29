"""Offline checks: python -B tests.py. No CUDA, model or package install required."""
import re
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import assets, corpus, export, train


class FakeResponse:
    url='https://example.org/model'
    history=()
    def __init__(self,code=200,content=b'abcdef',headers=None):
        self.status_code=code
        self.content=content
        self.headers=headers or {}
    def __enter__(self): return self
    def __exit__(self,*args): pass
    def raise_for_status(self): pass
    def iter_content(self,size): yield self.content
    def get(self,*args,**kwargs): return self


class Tests(unittest.TestCase):
    def test_data(self):
        rows=corpus.load_data()
        self.assertEqual([len(rows[s]) for s in ('train','eval')],[136,22])
        self.assertEqual(sum(r['mode']=='design' for r in rows['train']),40)
    def test_mask(self):
        class Tokenizer:
            eos_token_id=11
            def apply_chat_template(self,*args,**kwargs):
                assert kwargs['enable_thinking']==False
                return {'input_ids':[1,2]}
            def encode(self,*args,**kwargs): return [4,5]
        row=corpus.load_data()['train'][0]
        r=corpus.encode(Tokenizer(),row)
        self.assertEqual(r['labels'],[-100,-100,4,5,11])
        with self.assertRaises(ValueError): corpus.encode(Tokenizer(),row,4)
    def test_layers(self):
        self.assertTrue(re.fullmatch(train.TARGET,'model.language_model.layers.3.self_attn.q_proj'))
        self.assertTrue(re.fullmatch(train.TARGET,'model.language_model.layers.0.mlp.down_proj'))
        self.assertFalse(re.fullmatch(train.TARGET,'model.visual.layers.0.mlp.down_proj'))
    def test_resume(self):
        with tempfile.TemporaryDirectory() as d:
            out=Path(d)/'weights'
            digest=assets.hashlib.sha256(b'abcdef').hexdigest()
            for response in (FakeResponse(),FakeResponse(206,b'def',{'Content-Range':'bytes 3-5/6'})):
                (Path(d)/'weights.partial').write_bytes(b'abc')
                assets.fetch(response,response.url,out,digest)
                self.assertEqual(out.read_bytes(),b'abcdef')
                out.unlink()
            with patch('assets.time.sleep'), self.assertRaises(RuntimeError):
                assets.fetch(FakeResponse(),FakeResponse.url,out,'0'*64)
            self.assertFalse(out.exists())
    def test_verify(self):
        with tempfile.TemporaryDirectory() as d:
            folder=Path(d)
            out=folder/assets.NAME
            out.write_bytes(b'GGUF\x03\x00\x00\x00qwen35')
            h=corpus.sha(out)
            (folder/(assets.NAME+'.sha256')).write_text(h)
            corpus.dump(folder/'report.json',dict(run=assets.fingerprint()[0],files={},gguf_sha256=h))
            export.verify(folder)
            out.write_bytes(out.read_bytes()+b'bad')
            with self.assertRaises(ValueError): export.verify(folder)


if __name__=='__main__': unittest.main()
