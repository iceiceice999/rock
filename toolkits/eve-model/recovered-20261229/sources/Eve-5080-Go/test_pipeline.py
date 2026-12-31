"""Offline tests. Small fixtures stand in for weights; never load a GPU."""
import json,unittest,tempfile,re
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import patch
import pipeline,train,export,takeaway,assets,corpus,generation_probe

class Restart(unittest.TestCase):
    def setUp(self):
        self.stack=ExitStack()
        self.addCleanup(self.stack.close)
        self.temporary=Path(self.stack.enter_context(tempfile.TemporaryDirectory()))
        self.out=self.temporary/'runs'/'sample'
        self.out.mkdir(parents=True)
        for mod in (takeaway,pipeline,train,export):
            self.stack.enter_context(patch.object(mod,'destination',return_value=self.out))
        for mod in (takeaway,pipeline):
            self.stack.enter_context(patch.object(mod,'ROOT',self.temporary))
        for n in ['system.txt','design_system.txt']:(self.temporary/n).write_text('instruction')
        self.stack.enter_context(patch.object(train,'check_space'))
        self.rid=assets.fingerprint()[0]
        self.train=self.stack.enter_context(patch.object(train,'run_training',side_effect=AssertionError('training restarted')))
        self.conv=self.stack.enter_context(patch.object(export,'export',side_effect=AssertionError('conversion restarted')))
    def prepare_model(self):
        files=['adapter/adapter_config.json','adapter/adapter_model.safetensors','LICENSE','training.json']
        (self.out/'adapter').mkdir()
        for n in files: (self.out/n).write_bytes(b'example')
        weight=self.out/assets.NAME
        weight.write_bytes(b'GGUF\x03\0\0\0qwen35')
        digest=corpus.sha(weight)
        (self.out/(assets.NAME+'.sha256')).write_text(digest)
        corpus.dump(self.out/'report.json',dict(run=self.rid,files={Path(n).name:corpus.sha(self.out/n) for n in files[:2]},gguf_sha256=digest,
            comparison=dict(before=dict(correct=1),after=dict(correct=2))))
    def test_restart_preserves_zip_and_checksum(self):
        self.prepare_model()
        pipeline.run()
        file=self.temporary/'Eve-Model.zip'
        old=corpus.sha(file)
        self.assertEqual(Path(str(file)+'.sha256').read_text().split()[0],old)
        pipeline.run()
        self.assertEqual(old,corpus.sha(file))
        self.assertFalse(self.train.called or self.conv.called)
        (self.temporary/'system.txt').write_text('changed')
        with self.assertRaises(ValueError):pipeline.run()
        self.assertEqual(old,corpus.sha(file))
    def test_resume_after_network_loss(self):
        (self.out/'merged').mkdir()
        f=self.out/'merged'/'model.safetensors'
        f.write_bytes(b'weights')
        corpus.dump(self.out/'training_report.json',dict(run=self.rid,merged={f.name:corpus.sha(f)}))
        self.conv.side_effect=ConnectionError()
        with self.assertRaises(ConnectionError):pipeline.run()
        self.assertEqual(json.loads((self.temporary/'status.json').read_text())['state'],'incomplete')
        self.conv.side_effect=lambda *args:self.prepare_model()
        pipeline.run()
        self.assertTrue((self.temporary/'Eve-Model.zip').exists())
        self.assertFalse(self.train.called)
        self.assertEqual(self.conv.call_count,2)
    def test_bad_input_no_retrain(self):
        (self.temporary/'run-id.txt').write_text('different')
        with self.assertRaises(ValueError): pipeline.run()
        self.assertFalse(self.train.called or self.conv.called)
    def test_corrupted_merge_rejected(self):
        corpus.dump(self.out/'training_report.json',dict(run=self.rid,merged={'LICENSE':'broken'}))
        (self.out/'merged').mkdir()
        (self.out/'merged'/'LICENSE').write_text('changed')
        with self.assertRaises(ValueError):pipeline.run()
        self.assertFalse(self.train.called or self.conv.called)
    def test_no_duplicate_active_job(self):
        with pipeline.guard():
            with self.assertRaises(RuntimeError):
                with pipeline.guard(): pass
    def test_rescue(self):
        self.prepare_model()
        files=json.loads((self.out/'report.json').read_text())['files']
        with patch.object(takeaway,'BASE',self.out):
            p=takeaway.backup(self.out,files)
            self.assertEqual(p,takeaway.backup(self.out,files))
            self.assertEqual(p.name,'Eve-Adapter.zip')
            self.assertEqual(corpus.sha(p),Path(str(p)+'.sha256').read_text().split()[0])
    def test_heldout(self):
        data=corpus.load_data()
        self.assertEqual(generation_probe.SYSTEM,corpus.read(corpus.ROOT/'design_system.txt'))
        for case in generation_probe.CASES:
            self.assertNotIn(case['user'],[x['user'] for x in data['train']])
            ref=next(x for x in data['eval'] if x['user']==case['user'])
            good,_,items=generation_probe._parse_and_validate(ref['user'],ref['assistant'])
            self.assertTrue(good and all(generation_probe._sensitive_checks(case,ref['user'],items).values()))
    def test_launcher_paths(self):
        raw=(corpus.ROOT/'TRAIN-PC.cmd').read_bytes()
        self.assertTrue(raw.startswith(b'@echo off\r\n'))
        txt=raw.decode().replace('\r','')
        labels=set(re.findall(r'^:(\w+)',txt,re.M))
        self.assertFalse(set(re.findall(r'goto (\w+)',txt))-labels)
        copyline=next(line for line in txt.splitlines() if 'foreach($name in @(' in line)
        copied={x.replace(chr(92),'/') for x in re.findall(r"'([^']+[.](?:py|txt|jsonl))'",copyline)}
        self.assertEqual(copied,set(assets.fingerprint()[1]))
        self.assertFalse(re.search(r'(?im)^\s*(?:del|erase|rmdir|diskpart|format|remove-item)\b',txt))

if __name__=='__main__':unittest.main()
