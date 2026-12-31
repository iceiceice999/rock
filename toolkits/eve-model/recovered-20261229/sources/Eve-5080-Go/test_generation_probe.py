"""Offline smoke check for generation_probe; no model files or network needed."""
import json

from generation_probe import probe


QUOTE_PLAN = json.dumps(
    {
        "agents": [
            {
                "role": "案内抽出係",
                "goal": "南棟の休みを示す一文のみ原文のまま抜く",
                "needs": "request",
                "expect": "南棟は金曜休み。を句点まで一致させ、ほかの説明や見出しを付けない",
                "keyword": "南棟",
                "quote": True,
                "work": "chores",
            }
        ]
    },
    ensure_ascii=False,
)
RAIN_PLAN = json.dumps(
    {
        "agents": [
            {
                "role": "条件整理係",
                "goal": "水彩画見本市の最終条件を整理する",
                "needs": "request",
                "expect": "雨でも開催し、雨天中止の初案は採らない",
                "keyword": "",
                "quote": False,
                "work": "chores",
            },
            {
                "role": "紹介文担当",
                "goal": "雨でも開催する見本市のSNS向け下書きを80字以内で作る",
                "needs": "previous",
                "expect": "雨でも開催する旨を反映し、投稿しない",
                "keyword": "",
                "quote": False,
                "work": "write",
            },
        ]
    },
    ensure_ascii=False,
)


class FakeTokenizer:
    eos_token_id = 2
    pad_token_id = 0

    def apply_chat_template(self, messages, **kwargs):
        return [1 if "南棟の一文" in messages[1]["content"] else 3]

    def decode(self, token_ids, **kwargs):
        return {101: QUOTE_PLAN, 103: RAIN_PLAN}.get(int(token_ids[0]), "")


class FakeModel:
    device = "cpu"

    def generate(self, input_ids, **kwargs):
        row = input_ids.tolist()[0] if hasattr(input_ids, "tolist") else input_ids[0]
        output_token = 101 if row[0] == 1 else 103
        return [row + [output_token]]


class BrokenModel:
    device = "cpu"

    def generate(self, **kwargs):
        raise RuntimeError("offline fake failure")


def main():
    report = probe(FakeTokenizer(), FakeModel())
    json.dumps(report, ensure_ascii=False, allow_nan=False)
    assert report["status"] == "pass_sample_only", report
    assert report["passed_cases"] == 2, report

    failure = probe(FakeTokenizer(), BrokenModel())
    json.dumps(failure, ensure_ascii=False, allow_nan=False)
    assert failure["status"] == "generation_error", failure
    assert all(not row["generated"] for row in failure["results"]), failure
    print("generation_probe fake checks passed")


if __name__ == "__main__":
    main()
