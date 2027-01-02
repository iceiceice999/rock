# one-paste.ps1 が呼ぶ小さい道具。
#   python helper.py gpu                        GPU で本当に計算できるかを確かめる
#   python helper.py pack <学習の出力> <渡す先>   育てた差分だけを、チャットに添付できる大きさにまとめる
#   python helper.py report <渡す先>             点数を読み、結果.txt を書く
#   python helper.py parts <渡す先>              2 つの部品（抜き出し・設計）の点数を、前と比べて書く
import json, os, sys, zipfile


def gpu():
    import peft, torch, transformers
    if not torch.cuda.is_available():
        raise SystemExit("NO CUDA")
    x = torch.randn(1024, 1024, device="cuda", dtype=torch.bfloat16)
    value = float((x @ x).float().abs().mean())
    if not value > 0:
        raise SystemExit("GPU の計算の答えがおかしい")
    print("GPU_OK", torch.cuda.get_device_name(0), "torch", torch.__version__, "transformers", transformers.__version__, "peft", peft.__version__)


def pack(run, dest):
    from safetensors.torch import load_file, save_file
    small = os.path.join(run, "adapter_model.safetensors")
    save_file({k: v.half().contiguous() for k, v in load_file(os.path.join(run, "best", "adapter_model.safetensors")).items()}, small, metadata={"format": "pt"})
    target = os.path.join(dest, "eve-adapter-small.zip")
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
        z.write(small, "adapter_model.safetensors")
        z.write(os.path.join(run, "best", "adapter_config.json"), "adapter_config.json")
        z.write(os.path.join(run, "manifest.json"), "manifest.json")
    os.remove(small)
    print("small zip", round(os.path.getsize(target) / 1e6, 1), "MB")


def report(dest):
    lines = ["エヴァの小さいモデル（0.8B）の結果", ""]
    def read(name):
        try:
            with open(os.path.join(dest, name), encoding="utf-8") as f: return json.load(f)["sum"]
        except (OSError, ValueError, KeyError): return None
    hand, test = read("hand-result.json"), read("test-result.json")
    if hand:
        ok, n = sum(s["works"] for s in hand.values()), sum(s["n"] for s in hand.values())
        by = "、".join(f"{ {'en': '英語', 'zh': '中国語', 'ja': '日本語'}.get(k, k) } {s['works']}/{s['n']}" for k, s in hand.items())
        passed = ok >= 22 and all(s["works"] >= 11 for s in hand.values())
        lines += [f"初めて見る依頼 {n} 問のうち、仕事の種類が全部合ったのは {ok} 問（{by}）。",
                  "合格の線は 24 問中 22 問（英語と中国語が、どちらも 11 問以上）。" + ("→ 合格" if passed else "→ まだ届いていない。このファイルを Claude に見せてください。")]
    else: lines.append("採点はできていません。モデルのファイルはできています。")
    if test:
        ok, n = sum(s["linesOk"] for s in test.values()), sum(s["lines"] for s in test.values())
        lines.append(f"学習に使っていない文 {n} 個のうち、札が合ったのは {ok} 個（{100 * ok / max(1, n):.1f}%）。")
    lines += ["", "入っている物",
              "  eve-phone-Q4_K_M.gguf   できたモデル。これが本体",
              "  eve-adapter-small.zip   育てた差分だけ。Claude のチャットに添付すれば、本体を作り直せる",
              "  hand-result.json / test-result.json   採点の中身"]
    text = "\n".join(lines) + "\n"
    with open(os.path.join(dest, "結果.txt"), "w", encoding="utf-8-sig", newline="\r\n") as f: f.write(text)
    print(text)


def again(dest):  # ⑤ を、お手本を増やして学習し直した時
    def read(name):
        try:
            with open(os.path.join(dest, name), encoding="utf-8") as f: return json.load(f)["sum"]
        except (OSError, ValueError, KeyError): return {}
    def show(name, key, n, only=None):
        got = [s for k, s in read(name).items() if only is None or k in only]
        return f"{sum(s[key] for s in got)}/{sum(s[n] for s in got)}" if got else "測れず"
    both = lambda name, key, n, only=None: f"前の⑤ {show(name + '-before.json', key, n, only)} → 新しい⑤ {show(name + '-after.json', key, n, only)}"
    text = "\n".join(["⑤ 抜き出し。お手本を増やした結果", "", "手で書いた 24 問（全部合った数）: " + both("extract-hand", "all", "n"), "手で書いた 24 問の、1 行ずつ: " + both("extract-hand", "itemsOk", "items"),
        "学習に一度も出していない種類: " + both("extract-test", "all", "n", ("new",)), "学習に出した種類の、初めて見る文章: " + both("extract-test", "all", "n", ("en", "zh", "ja")),
        "", "このファイルの写真か中身を、Claude に送ってください。前の⑤は消していません。"]) + "\n"
    with open(os.path.join(dest, "結果.txt"), "w", encoding="utf-8-sig", newline="\r\n") as f: f.write(text)
    print(text)


def parts(dest):
    def read(name):
        try:
            with open(os.path.join(dest, name), encoding="utf-8") as f: return json.load(f)["sum"]
        except (OSError, ValueError, KeyError): return None
    def score(name, key, n="n"):
        got = read(name)
        return None if got is None else (sum(s[key] for s in got.values()), sum(s[n] for s in got.values()))
    show = lambda pair: "測れず" if pair is None else f"{pair[0]}/{pair[1]}"
    lines = ["エヴァの土台（0.8B 無検閲）に足す部品の結果", "", "⑤ 頼まれた項目を、文章から抜き出す"]
    for name, title in (("extract-hand", "手で書いた、初めて見る 24 問（全部合った数）"), ("extract-test", "先生が書いた、学習に出していない文章（全部合った数）")):
        lines.append(f"  {title}: 学習前 {show(score(name + '-before.json', 'all'))} → 学習後 {show(score(name + '-after.json', 'all'))}")
    lines.append(f"  手で書いた 24 問の、1 行ずつ: 学習前 {show(score('extract-hand-before.json', 'itemsOk', 'items'))} → 学習後 {show(score('extract-hand-after.json', 'itemsOk', 'items'))}")
    new = [(read(f"extract-test-{when}.json") or {}).get("new") for when in ("before", "after")]
    if all(new): lines.append(f"  そのうち、学習に一度も出していない種類の項目: 学習前 {new[0]['all']}/{new[0]['n']} → 学習後 {new[1]['all']}/{new[1]['n']}")
    lines += ["", "② 依頼を担当に分ける（設計）"]
    for name, title in (("design-hand", "前と同じ 24 問（合格の線は 22）"), ("design-hand2", "今日新しく書いた 36 問（日本語 12 問を含む）")):
        lines.append(f"  {title}: 前の物 {show(score(name + '-v1.json', 'works'))} → 新しい物 {show(score(name + '-v2.json', 'works'))}")
    pair = [(read(f"design-hand2-{v}.json") or {}).get("ja") for v in ("v1", "v2")]
    if all(pair): lines.append(f"  そのうち日本語: 前の物 {pair[0]['works']}/{pair[0]['n']} → 新しい物 {pair[1]['works']}/{pair[1]['n']}")
    lines += ["", "このファイルの写真か中身を、Claude に送ってください。使う方は、点数を見て決めます。前の物は消していません。"]
    text = "\n".join(lines) + "\n"
    with open(os.path.join(dest, "結果.txt"), "w", encoding="utf-8-sig", newline="\r\n") as f: f.write(text)
    print(text)


{"gpu": gpu, "pack": pack, "report": report, "parts": parts, "again": again}[sys.argv[1]](*sys.argv[2:])
