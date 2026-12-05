# test-writer

関数のシグネチャを受け取り、pytest のテストひな形を生成する開発支援エージェント。
生成するのはテストコードのテキストのみ。ファイルの書き込みや実行はしない。

## 使い方

```
draft_tests(func_name, params) -> str   # pytest のコード文字列を返す
```

## ライセンス

Apache-2.0。
