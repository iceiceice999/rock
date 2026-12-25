/**
 * 後続入口（受け取り箱・SNS・拡張）が共有する fail-closed の返答。
 * 入力本文だけを端末内で受け取り、描画時に保存・掲載・通信をしない。
 */
import { noahMakeSearchAnswer, type NoahMakeOnMissAnswer, type NoahMakeOnMissInput } from './noah-make-on-miss.ts';

/**
 * Apply the same local no-result decision to a later entry. Empty input has no decision.
 * evidence は、確かめた型の候補（W-eve-search-to-build-3。lib/noah-make-candidates.ts の noahMakeEvidence が、端末の中で作る）。
 * 渡さない入口は、今までどおり、候補なしで判定する（「待つ」か「できない」）。
 */
export function noahMakeEntryAnswer(words: string, evidence?: Pick<NoahMakeOnMissInput, 'candidates' | 'connected'>): NoahMakeOnMissAnswer | null {
  return evidence ? noahMakeSearchAnswer(words, { candidates: evidence.candidates, connected: evidence.connected }) : noahMakeSearchAnswer(words);
}
