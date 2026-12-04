"""テスト共通の準備。

- プロジェクトルートを import パスに入れる。
- フィクスチャのコードが絶対に import/実行されないよう見張るための番兵。
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

FIXTURES = ROOT / "demo" / "fixtures"
