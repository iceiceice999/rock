import type { NoahSnsConfig, NoahSnsProvider, NoahSnsRuleSpec, NoahSnsSendAction } from './noah-sns-core.ts';

export function noahXRuleProblem(spec: NoahSnsRuleSpec, config: NoahSnsConfig | undefined): string | null {
  if (spec.action === 'inbox' || spec.action === 'notify') return null;
  if (spec.action === 'reply+dm') return 'X では、1 回のやり取りに返事を 1 つだけ選んでください。';
  if (spec.action === 'dm' && spec.trigger.kinds.some(kind => kind !== 'dm')) {
    return 'X の DM は、相手から届いた DM にだけ返せます。';
  }
  if (spec.action === 'reply' && (!spec.condition.keywords.length || spec.trigger.kinds.some(kind => kind !== 'reply' && kind !== 'mention'))) {
    return 'X では、相手が返事を求める言葉を指定してください。';
  }
  return spec.writing.mode === 'ai' && config?.NOAH_X_SNS_AI_APPROVED !== '1'
    ? 'X の AI による自動返信には、X の書面での承認が必要です。' : null;
}

export function noahSnsProviderText(provider: NoahSnsProvider, action: NoahSnsSendAction, value: string) {
  if (provider !== 'x' || !value.trim()) return value;
  const note = action === 'dm' ? '止める時は「停止」と送ってください。' : '止める時は「停止」と返信してください。';
  return value.trimEnd().endsWith(note) ? value : `${value.trimEnd()}\n${note}`;
}
