"""テスト用の候補づくり補助。"""

from harvest.models import AgentCandidate, AgentFile


def make_candidate(ref="x", files=None, metadata=None):
    """{相対パス: テキスト} から候補を作る。"""
    files = files or {}
    agent_files = [
        AgentFile(relpath=p, size=len(t.encode("utf-8")), text=t)
        for p, t in files.items()
    ]
    return AgentCandidate(
        source_kind="test",
        source_ref=ref,
        files=agent_files,
        metadata=metadata or {},
    )


CLEAN_README = "# tool\n\n何かする開発支援エージェント。外部送信なし。\n\nMIT License.\n"
CLEAN_CODE = "def run(x):\n    return x + 1\n"


def clean_candidate(ref="clean"):
    return make_candidate(
        ref,
        files={"README.md": CLEAN_README, "agent.py": CLEAN_CODE},
        metadata={"description": "きれいなテスト用エージェント", "license": "MIT"},
    )
