"""One local run. A failed conversion resumes without redoing completed training."""
from pathlib import Path
from contextlib import contextmanager
import os,sys,json,datetime,traceback,time
from corpus import ROOT, dump,sha
from assets import destination,fingerprint
import train, takeaway

@contextmanager
def guard():
    handle=(ROOT/'session.lock').open('a+b')
    try:
        if os.name=='nt':
            import msvcrt
            handle.seek(0)
            msvcrt.locking(handle.fileno(),msvcrt.LK_NBLCK,1)
        else:
            import fcntl
            fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB)
    except OSError:
        handle.close()
        raise RuntimeError('この作業場所ですでに起動中です。元の画面を確認してください。') from None
    try: yield
    finally: handle.close()

def record(state,error=''):
    folder=destination()
    history=folder/'training.json'
    try: n=len(json.loads(history.read_text(encoding='utf-8')))
    except (OSError,ValueError): n=0
    status=dict(timestamp=datetime.datetime.now(datetime.timezone.utc).isoformat(),state=state,run=fingerprint()[0],
                updates_logged=n,checkpoint_saved=(folder/'progress.pt').is_file(),
                adapter_saved=(ROOT/'Eve-Adapter.zip.sha256').is_file(),merged=(folder/'training_report.json').is_file(),
                error_type=error)
    dump(ROOT/'status.json',status)

def run():
    with guard():
        start=time.monotonic()
        rid=ROOT/'run-id.txt'
        key=fingerprint()[0]
        if rid.exists():
            if rid.read_text(encoding='ascii').strip()!=key: raise ValueError('教材または処理が変わっています。既存結果を保護します。')
        else:
            with rid.open('x',encoding='ascii') as f: f.write(key)
        try:
            record('in_progress')
            train.main()
            record('packaging')
            takeaway.finish()
            record('verified')
            print('今回の実行時間（準備を除く）',round(time.monotonic()-start),'秒',flush=True)
        except BaseException as exc:
            record('incomplete',type(exc).__name__)
            if (ROOT/'Eve-Adapter.zip.sha256').is_file():
                print('LoRAを保全済み。Eve-Adapter.zip と .sha256 を持ち帰れます。GGUF完了は未確認。',flush=True)
            if (destination()/'training_report.json').is_file():
                print('統合済み。再開時は照合後、学習を飛ばして変換をやり直します。',flush=True)
            raise

if __name__=='__main__': run()
