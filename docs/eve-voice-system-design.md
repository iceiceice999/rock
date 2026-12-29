# Eve 音声システム設計書

**状態:** 初期実装済み。オンライン多言語STTを接続し、ライブ音声会話・多言語TTS・録音要約は後続実装。  
**調査日:** 2026-12-29  
**対象:** `new-chat-3/work/main` のEve/Noah音声実装

初期実装では、STT共通インターフェース、Sonioxの途中結果・自動言語判定、短命の一回限り認証、端末内標準とWhisperを追加した。標準はAPIキー不要の端末内Whisperで、自動言語判定にも対応する。初回だけ約1.1 GBのモデル取得が必要で、その後の音声認識は端末内で行う。Sonioxを選んだ時だけ音声をオンラインへ送り、本番で使うにはCloudflare Worker Secret `SONIOX_API_KEY` が必要。

## 1. 目的と設計判断

Eveの音声を、いまある端末内の書き取りと音声操作を活かしながら、多言語で聞き取りやすく、話の途中でも自然にやりとりできる仕組みにする。CodexやClaudeの非公開内部実装を推測してコピーするのではなく、公開されている操作体験とオープンソースの実装例を参考にする。

この設計の中心は、**端末内の音声経路と、利用者が選んだオンライン高品質経路を同じ音声インターフェースで切り替えること**。ネット接続を使う高品質経路を追加しても、音声の送信先と保存方法を画面に示し、利用者の選択なしに録音を外へ送らない。

「全言語対応」は一つのモデルで完全保証できないため、対応言語を認識・音声出力ごとに公開し、言語の自動判定、言語の混在、未対応時の回復を設計対象にする。

## 2. Eveの現状

| 現在の部品 | 実装されていること | 設計への影響 |
|---|---|---|
| `lib/eve-voice-language.ts` | 日本語、英語、中国語、韓国語、スペイン語、アラビア語の6言語。 | UIに出せる言語が限られ、未登録言語は日本語へ戻る。自動判定とプロバイダー別言語カタログが必要。 |
| `lib/eve-dictation.ts` | ブラウザーの端末内音声認識を使う。言語データの追加は利用者が押した時だけ。途中結果、最大3候補、短いプロジェクト用語ヒント、30秒上限がある。 | プライバシーを保つ標準経路として残す。ブラウザーと端末に依存するため、言語・端末ごとの差をUIで説明する。 |
| `lib/eve-whisper.ts` / `lib/eve-whisper-worker.ts` | Whisper large-v3-turbo Q8を端末内に準備し、録音停止後に文字起こしする。モデルは約1.1 GB、1回最大30秒。明示言語または自動判定を使う。 | APIキーなしの標準経路。初回だけモデル取得が必要。ストリーミング字幕は表示せず、停止後に処理する。 |
| `lib/mini-local-speech.ts` | Eveの音声操作用。現在は日本語の端末内認識だけ。 | 音声操作を多言語化するには設定・言語データ・応答音声を共通化する。 |
| `lib/eve-voice.ts` | 日本語の端末内読み上げ、こだま除去、話の途中の割り込み。 | 割り込みの基本ロジックを維持し、ストリーミング音声とVADに接続する。読み上げの多言語化は別作業。 |
| `lib/eve-voice-context.ts` とworker | ローカルQwenが書き取り候補を比較し、採用前に修正候補を提示する。前後の短い文章だけを使う。 | 現行の安全な修正候補機能として残す。認識本文を勝手に書き換えたり、会話命令として実行したりしない。 |
| `components/noah-engineering-eve.tsx` / `components/eve-interaction-panel.tsx` | 音声依頼を既存のEve会話・仕事セッションへ渡す。実行前の確認は画面で行い、音声は承認にならない。 | タスク、確認、キャンセルは既存セッションを再利用し、音声再生の停止と仕事の停止を分ける。 |

調査した範囲では、既存コードにリアルタイム音声用のサーバー接続や多言語音声ゲートウェイは見つからなかった。したがって、オンライン音声を加える場合はバックエンド経路と鍵管理が新規に必要になる。

## 3. 利用者に提供するモード

### A. 音声入力・書き取り

- 話している途中の文字を入力欄に出し、停止後に確定する。
- 聞き取り候補を確認・編集できる。現行の端末内Whisperと文章の文脈補正を利用できる。
- 「端末内」と「オンライン高品質」を選べる。オンラインを選ぶ前に送信先を明示する。

### B. ライブ会話・音声操作

- 話し終わりを自動検出し、字幕と返答音声を同じ会話に流す。
- Eveの返答中に利用者が話したら、返答音声を止めて割り込みを認識する。
- Codex/Claudeの公開体験と同じく、音声から既存の会話や仕事を開始し、進捗を聞ける。
- 音声の停止は読み上げだけを止める。仕事を止める操作は別にし、実行確認は画面で続ける。

### C. 録音・要約（後続段階）

- 明示操作で開始、一時停止、再開、終了する。
- 終了後に文字起こし・要約・決定事項を見せてから会話へ保存する。
- 生音声は既定で保存しない。保存が必要な機能では目的と削除方法を開始前に示す。

## 4. システム構成

```mermaid
flowchart LR
  U[利用者] <-->|音声・字幕・文字| C[既存Eve UI]
  C --> A[Voice Session Controller]
  A --> L[ローカル経路: Browser Speech / Whisper]
  A <-->|許可された時だけ音声ストリーム| G[Voice Gateway]
  G --> S[多言語STT Adapter]
  G --> T[ストリーミングTTS Adapter]
  L --> E[既存Eve会話・仕事セッション]
  S --> E
  E --> T
  E -->|進捗・確認・結果| C
  T --> A
```

### Voice Session Controller（ブラウザー）

- マイク許可、入力デバイス、録音中表示、ミュート、VAD、部分/確定字幕、キャンセルを管理する。
- `IDLE → CONNECTING → LISTENING → TRANSCRIBING → RESPONDING` の音声状態を管理する。
- 仕事の状態は音声状態と別に管理する。タブを閉じた時の停止は既存Eveの挙動に合わせる。
- 生音声を保存しない。認識結果の修正候補は既存UIどおり利用者が採用する。

### Voice Gateway（新規、オンライン経路のみ）

- サーバー側にプロバイダー資格情報を保管する。ブラウザーへ長期APIキーを渡さない。
- 短命のセッション認証、接続の切断、発話単位の言語情報、部分/確定結果を扱う。
- 音声、字幕、ログの保存方針をモードごとに分ける。
- STT/TTSプロバイダーを交換可能にする。Eve本体の会話・タスク権限をプロバイダーへ預けない。

### Eve会話・仕事セッション

- 文字入力、書き取り、ライブ音声を同じ会話IDに結び付ける。
- 既存の仕事IDと進捗を再利用し、`task.started / progress / completed / failed` を字幕と読み上げへ流す。
- 依頼の確認、ツールの許可、実行開始は既存の画面上の手順を保つ。

## 5. 音声APIの境界

既存のUIからブラウザーAPIや特定の音声会社へ直接依存させず、以下の共通契約を設ける。

```ts
type EveSttRequest = {
  signal: AbortSignal;
  handlers: { heard(text: string, final: boolean, alternatives?: string[]): void; ended(message?: string): void };
  language: string | 'auto';
  limitMs: number;
  contextEnabled: boolean;
  contextText: string;
};

interface EveSttProvider {
  readonly id: 'browser' | 'whisper' | 'soniox';
  readonly sendsAudioOnline: boolean;
  listen(request: EveSttRequest): Promise<() => void>;
}
```

TTSも同様に、言語一覧、ストリーム再生、割り込み時のcancelを持つ`EveTtsProvider`にする。まずは既存の日本語ローカル読み上げをそのアダプターへ包み、オンライン音声を選んだ時だけ対応プロバイダーを有効にする。

## 6. 多言語STTの選定

| 経路 | 用途 | 長所 | 留意点 |
|---|---|---|---|
| ブラウザー端末内音声認識 | 低負荷のローカル入力 | 音声を外へ送らない。現行コードがある。 | 端末・ブラウザー依存。利用可能言語が限られる。 |
| Whisper large-v3-turbo Q8 | APIキー不要の標準。端末内の多言語・録音後書き取り | 幅広い言語と自動言語判定。初回モデル取得後は音声を端末内で処理する。 | 約1.1 GBの端末容量を使い、停止後に処理する。 |
| Soniox Streaming STT | 利用者が選ぶオンライン音声認識 | 60以上の言語と発話内の言語切り替えをうたう。部分結果をライブで扱える。 | 実際の日本語・固有名詞・雑音の性能をEveの条件で評価する。ネット接続とサーバー側 `SONIOX_API_KEY` が必要。 |
| Speechmatics | 比較・代替候補 | 多言語の自動切り替えを提供している。 | Eveの評価セットでSonioxと比較してから追加する。 |

標準は端末内Whisperとして、APIキー設定なしでも音声入力できるようにする。自動言語判定もWhisperで行う。ライブ字幕が必要な利用者はSonioxを選べるが、音声がオンラインへ送られ、サーバー側キーが必要であることを選択画面に示す。言語設定は「自動」と明示指定を用意し、短い相づちだけでは言語を切り替えない。

言語名一覧をコードに固定せず、各プロバイダーの対応言語からUIを作る。ユーザーが選んだ言語はヒントにし、発話内で複数言語が混ざる結果を一言語へ無理に翻訳・置換しない。認識信頼度が低い固有名詞・数字は候補を提示する。

## 7. 録音・権限・保存

- 初期値は現在のローカル処理を維持する。オンラインSTT/TTSは利用者が明示的に選ぶ。
- マイク使用中、オンライン送信中、モデル準備中を別々に表示する。
- API資格情報はサーバー側で管理し、短命セッションだけをブラウザーへ渡す。
- 本番のCloudflare Workerには `SONIOX_API_KEY` をSecretとして登録する。長期キーをソース、通常の`vars`、ブラウザーへ置かない。
- ライブ会話と書き取りは、既定で生音声を永続保存しない。既存の会話保存対象である文字・結果と、音声保存を混同しない。
- 音声操作の内容を仕事に渡す前に字幕を表示し、実行前確認は画面に残す。
- 録音・要約は、保存先・削除・参加者への通知を定義してから後続段階で実装する。

## 8. OSSテンプレートの使い方

| テンプレート | Eveへの適合 | 採用方法 |
|---|---|---|
| [LiveKit Agent Starter for Node](https://github.com/livekit-examples/agent-starter-node) | TypeScript/Node。WebRTC、割り込み、観測の参照になる。 | Gatewayを別サービス化する段階の候補。内蔵turn detectorの言語範囲だけに頼らず、STTの対応言語で補う。 |
| [Pipecat](https://github.com/pipecat-ai/pipecat) と [Soniox voice example](https://github.com/pipecat-ai/pipecat/blob/main/examples/voice/voice-soniox.py) | STT/TTSプロバイダーを差し替える設計例。例自体はPython。 | イベント分割とプロバイダー境界を参考にする。Eve本体がTypeScriptなので、最初からPythonへ移植しない。 |
| [OpenAI Realtime guide](https://developers.openai.com/api/docs/guides/realtime) | 低遅延音声、割り込み、ツール連携の公開設計。 | 音声状態と会話/タスク状態の分離、VADイベント設計を参照する。 |
| [OpenAI voice agents guide](https://developers.openai.com/api/docs/guides/voice-agents) | 音声ループと長いバックエンド作業を分ける設計。 | 既存Eveの仕事セッションと音声セッションを分ける時の参照にする。 |

## 9. 実装段階と完了条件

### 現在の実装

- **完了:** `EveSttProvider`境界、端末内Browser/WhisperとSonioxの選択、Sonioxの自動言語判定・部分結果・確定結果、言語ヒント、30秒録音制限、停止時の最終確定、マイク/Socketの後片付け。
- **完了:** 認証済みEveユーザーだけに、60秒有効・一回使用・1セッション45秒までのSonioxトークンを発行するAPI。
- **完了:** Whisperに自動言語判定を追加。新規利用の標準プロバイダーをAPIキー不要のWhisperにし、「自動」も端末内で認識する。従来の明示選択は尊重する。
- **本番有効化に必要:** Cloudflare Worker Secret `SONIOX_API_KEY`。鍵が未設定ならオンライン選択はエラー表示し、ローカル経路は引き続き使える。
- **後続:** Eveの音声操作パネルでの多言語常時接続、多言語TTS、継続仕事の音声進捗、録音・要約。

1. **共通インターフェース**: STT/TTS、言語カタログ、キャンセル、字幕イベントを定義する。既存ローカル経路をアダプターとして接続する。既存の6言語固定と未登録言語の日本語フォールバックを解消する。
2. **多言語・自動判定**: UIに自動判定とプロバイダー対応言語を出す。ローカルWhisperを既定で使い、オンライン利用は明示選択とサーバー側セッション認証のあるSonioxに限定する。
3. **ライブ会話**: VAD、部分字幕、自然な発話終了判定、音声割り込み、再接続を実装する。TTSをアダプターに統合し、まず日本語ローカル声、続けて多言語音声を追加する。
4. **Codex型の仕事継続**: 既存Eve仕事IDと音声セッションを結び、進捗・確認要求・完了を字幕と音声へ出す。読み上げ停止と仕事キャンセルを別操作にする。
5. **録音・要約**: 一時停止・プレビュー・削除・保存方針を定義してから追加する。

各言語でWER/CER、固有名詞・数字、言語混在、雑音、話者のアクセント、途中割り込み、部分字幕の遅延、初回音声の遅延を測る。平均値だけで判定せず、言語別に利用可能・試験中・未対応の状態を表示する。

## 10. 参考資料

- [ChatGPT Voice](https://help.openai.com/en/articles/20001274-chatgpt-voice)
- [Agentic tools in ChatGPT](https://help.openai.com/en/articles/20001275-agentic-tools-in-chatgpt)
- [ChatGPT Record](https://help.openai.com/en/articles/11487532-chatgpt-record)
- [Claude Voice Mode](https://support.claude.com/en/articles/11101966-use-voice-mode)
- [Claude Code voice dictation](https://code.claude.com/docs/en/voice-dictation)
- [Claude Code desktop](https://code.claude.com/docs/en/desktop)
- [OpenAI Realtime API](https://developers.openai.com/api/docs/guides/realtime)
- [OpenAI GPT-Live](https://developers.openai.com/api/docs/guides/live)
- [Soniox STT models](https://docs.soniox.com/stt/models)
- [Soniox language identification](https://docs.soniox.com/stt/concepts/language-identification)
- [Speechmatics languages](https://docs.speechmatics.com/speech-to-text/languages)
