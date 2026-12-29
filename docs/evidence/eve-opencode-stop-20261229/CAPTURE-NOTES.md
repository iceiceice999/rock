# 保存時点と読み方の補足

未コミットファイルは最終保存時点で 9 件。READMEの8件という説明は収集開始時点の数であり、manifest.json の changed / untracked と実際の working-files を正とする。

資料フォルダは他の作業も更新している。verification.json に保存後に変わったファイル名を記録し、保存時点の版は全て保持した。active.lock は0バイトの使用中ファイルなので同じ0バイトの履歴として保存した。実行中ロックとして復元しない。

OpenCodeの公式exportは空のassistantメッセージ1件を省略する。そのレコードも sqlite-session-rows.json に含むため、そちらは公式exportより1件多い。

.gitattributes の -text によりファイルの改行を含め保存したままGitで保管する。checksums.json で照合する。
