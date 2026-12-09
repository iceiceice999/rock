"""振り分け役（Eve がどの専門家に回すかを決める部分）。

LLM を使わない、軽い文字の分類器（文字 1〜3 個の並びの頻度 + ロジスティック回帰）。
数 MB で、1 問 1 ミリ秒ほど。各分野の学習用の問いだけで学び、評価用の問いで正確さを測る。

使い方:
  python router.py --out work/eve-swarm/router.pkl --per-domain 1500
"""
from __future__ import annotations

import argparse
import json
import pickle
import time

from domains import SPECS, load_domain


def build(per_domain: int):
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import make_pipeline

    texts, labels, evals = [], [], []
    for name in SPECS:
        d = load_domain(name, n_train=per_domain, n_eval=200)
        texts += [i.question for i in d.items["train"]]
        labels += [name] * len(d.items["train"])
        evals += d.items["eval"]
    clf = make_pipeline(
        TfidfVectorizer(analyzer="char_wb", ngram_range=(1, 3), min_df=2, sublinear_tf=True, max_features=50000),
        LogisticRegression(max_iter=2000, C=4.0),
    )
    clf.fit(texts, labels)
    return clf, evals


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--per-domain", type=int, default=1500)
    args = ap.parse_args()
    clf, evals = build(args.per_domain)
    t = time.perf_counter()
    preds = clf.predict([i.question for i in evals])
    ms = (time.perf_counter() - t) * 1000 / len(evals)
    acc = sum(p == i.domain for p, i in zip(preds, evals)) / len(evals)
    wrong = [(i.domain, p, i.question[:60]) for p, i in zip(preds, evals) if p != i.domain]
    with open(args.out, "wb") as f:
        pickle.dump(clf, f)
    print(json.dumps({"router_accuracy": round(acc, 4), "eval_questions": len(evals), "ms_per_question": round(ms, 3), "wrong": wrong[:10]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
