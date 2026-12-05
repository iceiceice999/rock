"""安全・品質ゲート。

候補のコードは絶対に実行しない。すべて静的走査(テキストを読んでパターンを探す)。
"""

from .pipeline import run_gate, ALL_CHECKS  # noqa: F401
