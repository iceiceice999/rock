"""Read private Cardputer drafts over USB. Does not contact the marketplace."""
import argparse
import json
import os
import re
import shlex
import time
from datetime import datetime, timezone, timedelta
from pathlib import Path

ROOT = Path.home() / 'Documents/Eve-Cardputer'
JST = timezone(timedelta(hours=9))
SERVICES = {
    'copy': ('商品名とコピー', '商品1点の名前2案とコピー。商標・競合は別途確認。'),
    'social': ('PR投稿', '紹介文と写真の構図案。撮影・投稿・拡散は含まない。'),
    'article': ('記事構成', '記事1本分の疑問と見出し。本文や順位保証は含まない。'),
    'slides': ('資料構成', '5枚の構成案。画像・ファイル制作は別工程。'),
    'script': ('台本', '30秒動画の構成。撮影・編集は別工程。'),
    'qa': ('テスト手順', '正常時と異常時の手順。実施や合否判定は別工程。'),
}


def identity():
    line = next(s for s in (ROOT / 'Start-Eve.command').read_text().splitlines() if s.startswith('exec '))
    args = shlex.split(line)
    return args[args.index('--serial') + 1]


def query(port, cmd):
    port.reset_input_buffer()
    port.write(('WORK ' + cmd + '\n').encode('utf-8'))
    limit = time.monotonic() + 5
    lines = []
    while time.monotonic() < limit:
        raw = port.read_until(b'\n', 1024)
        if not raw.startswith(b'WORK '):
            continue
        row = raw.decode('ascii').strip().split()
        if row == ['WORK', 'END']:
            return lines
        if row[1] in ('REJECT', 'BUSY', 'EMPTY'):
            raise RuntimeError('本体が待機中か、入力が重複・未対応です。ホームで再確認してください。')
        if cmd != 'LIST':
            return row
        if row[1] != 'ROW' or len(lines) >= 8:
            raise ValueError('unexpected list response')
        lines.append(row)
    raise TimeoutError('本体の応答がありません。接続と実行中のEveを確認してください。')


def snapshot(port):
    state = query(port, 'STATE')
    if len(state) != 13 or state[:3] != ['WORK', 'STATE', '1'] or state[-1] != 'UNVERIFIED':
        raise ValueError('invalid state')
    if int(state[10]):
        raise RuntimeError('処理中です。RUNで待ち件数が0になったら再度取得してください。')
    rows = []
    for line in query(port, 'LIST'):
        _, _, slot, seq, source, key, phase, cap, applicants, days, seen, price, balance, away = line
        if not re.fullmatch('[0-7]', slot) or key not in SERVICES or not re.fullmatch('[0-9]{1,9}', source):
            raise ValueError('invalid source')
        if phase == 'ERROR':
            raise RuntimeError('作成失敗の記録があります。本体で確認してください。')
        if phase not in ('CHECK', 'SKIP', 'DRAFT') or (source == '0') != (phase == 'DRAFT'):
            raise ValueError('invalid phase')
        data = query(port, 'GET ' + slot)
        if data[:3] != ['WORK', 'TEXT', seq] or len(data) != 4:
            raise ValueError('draft changed, retry')
        text = bytes.fromhex(data[3]).decode('utf-8')
        if not text or any(ord(c)<32 and c!='\n' for c in text):
            raise ValueError('invalid text')
        rows.append(dict(seq=int(seq), source=int(source), role=key, status=phase, ceiling=int(cap),
                         applicants=int(applicants), days=int(days), seen=int(seen), price=int(price),
                         estimated_balance=int(balance), usb_idle=bool(int(away)), text=text))
    end = query(port, 'STATE')
    if state[6:11] != end[6:11]:
        raise RuntimeError('読取中に一覧が更新されました。再度取得してください。')
    return dict(scans=int(state[6]), last_page_count=int(state[7]), created=int(state[9]),
                enabled=state[3]=='1', online_enabled=state[4]=='1', received_yen=None,
                rows=sorted(rows, key=lambda r: -r['seq']))


def report(record):
    result = ['Noah 本体の作業記録', '', '入金 未照合。応募、契約、納品、請求は実行していません。',
              f"検索成功 {record['scans']}回　前回の一覧 {record['last_page_count']}件　累積作成 {record['created']}件",
              '一覧のみの分類です。依頼の全文・利用条件・締切と現在の受付状況は本人が確認してください。',
              '試算は別サービス1件の仮価格から手数料想定22%、予備10%、作業160円、確認20分×50円を引いたものです。',
              '営業、税、追加の修正費用は含みません。作例の数と掛け合わせて収入に換算できません。']
    for r in record['rows']:
        title, scope = SERVICES[r['role']]
        result += ['', '──────────', f"#{r['seq']}　{title}", scope]
        if r['source']:
            date = datetime.fromtimestamp(r['seen'], JST).strftime('%Y-%m-%d %H:%M')
            result += [f"https://coconala.com/requests/{r['source']}",
                       f"取得時点 {date} JST　応募{r['applicants']}件　残り{r['days']}日　表示予算上限 {r['ceiling']:,}円",
                       '見送り（応募10件超または仮価格が予算超過）' if r['status']=='SKIP' else '詳細の確認待ち。応募判断は保留。',
                       '以下は需要の分野に対応する架空の作例です。個別依頼への回答ではありません。']
        else:
            result.append('本人用の下書き。商品情報と表現を確認してください。')
        result += [f"別サービスの試算　仮価格 {r['price']:,}円　差引 {r['estimated_balance']:,}円", r['text']]
    return '\n'.join(result) + '\n'


def main():
    from serial.tools.list_ports import comports
    from serial import Serial
    parser = argparse.ArgumentParser()
    parser.add_argument('--serial')
    parser.add_argument('--brief', choices=['copy', 'social'])
    args = parser.parse_args()
    serial = args.serial or identity()
    device, = [p.device for p in comports() if (p.vid,p.pid,p.serial_number)==(0x303a,0x1001,serial)]
    command = None
    if args.brief:
        item = input('商品名（日本語12文字目安） ').strip()
        feature = input('特徴（日本語21文字目安） ').strip()
        if not (0 < len(item.encode()) <= 36 and 0 < len(feature.encode()) <= 63) or any(c in item+feature for c in '|\r\n'):
            raise ValueError('長さまたは記号を確認してください。')
        command = ('COPY ' if args.brief=='copy' else 'POST ') + item + '|' + feature
    with Serial(None,115200,timeout=.35,write_timeout=1,exclusive=True) as port:
        port.dtr=port.rts=False
        port.port=device
        port.open()
        time.sleep(1.6)
        if command:
            if query(port,'STATE')[3]!='1':
                raise RuntimeError('R画面でSを押してRUNにしてください。')
            query(port,command)
            for _ in range(22):
                time.sleep(1)
                if query(port,'STATE')[10]=='0':
                    break
        record = snapshot(port)
    os.umask(0o077)
    folder = ROOT/'Noah-Agents'/'Cardputer'/datetime.now(JST).strftime('%Y%m%d-%H%M%S-%f')
    folder.mkdir(parents=True)
    (folder/'drafts.json').write_text(json.dumps(record,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    path = folder/'Noah.txt'
    path.write_text(report(record),encoding='utf-8')
    print(path)


if __name__ == '__main__':
    main()
