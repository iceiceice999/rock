# 345 — PR #366（みんなの計算の速い便。作業票 300）を main に入れる

作成: 2026-12-24（Claude Opus）。実装する人: Codex。前提: 344 の後。

## わかっている事

- PR の題は「速い便」だが、**本文は別の作業（297 の詳細の画面）の文が入っている。** 変えた file は速い便だけ（22 file）。本文を、`docs/services/noah-compute-pool.md` の「速い便」の節に合わせて書き直す。
- ぶつかるのは 6 file。全部、表の数まわり（343 の一覧から schema と i18n を除いた物）。
- 2026-12-21 の本人決定「日常の利用は無料。従量の料金を設けない」とのぶつかりを見た。速い便が払うのは**計算枠**で、お金ではない。なので入れてよい。ただし画面に円の値段が 1 つでも出るなら、出さない。

## 手順

1. 枝 `claude/noah-compute-express-295` を checkout し、`git merge origin/main`。
2. migration・journal・database-status・2 つの試験は、343 と同じ。この migration は列を足す（`ALTER TABLE`）ので、2 回流せない。`tests/migration-union.test.mjs` にある、列を足す migration の扱いに合わせる。
3. main の 12-20〜21 の変更（iPhone 版のみんなの計算、#386）が `lib/noah-compute-pool-*.ts` に触れている時は、両方の動きを残す。
4. `rg -n '円|¥|JPY' components/noah-compute-pool.tsx lib/noah-i18n-pool.ts` で、値段の文が無い事を確かめる。
5. 343 の 8 の表の検査と `node --experimental-strip-types --test tests/noah-compute-pool*.test.mjs`、typecheck、lint。
6. PR 本文を直し、push。緑で merge commit。

## 合格の条件

`NOAH_COMPUTE_EXPRESS` が閉じている時、配る順・払う枠の差分 0。円の値段の文 0。
