"""テストひな形エージェント。pytest のコード文字列を組み立てて返す。"""


def draft_tests(func_name: str, params: list[str]) -> str:
    args = ", ".join(params)
    lines = [
        "import pytest",
        "",
        f"def test_{func_name}_basic():",
        f"    # TODO: {func_name}({args}) の基本動作を確認",
        f"    result = {func_name}({args})",
        "    assert result is not None",
    ]
    return "\n".join(lines)
