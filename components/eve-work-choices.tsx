'use client';
import { useState } from 'react';
import { eveParsePainSpeech, evePainScopedCards, eveMatchPainCards, EVE_PAIN_MIN_COVERAGE } from '@/lib/eve-pain-intake';
import { divisionDraft, divisionMark, workChoices, type WorkSide } from '@/lib/eve-work-choices';
import cards from '@/data/noah-part-cards.json';
import { useNoahLocale } from './noah-locale';
import css from './eve-work-choices.module.css';

type Props = { draft: string; previous: string; disabled: boolean; append: (text: string) => void };
export default function EveWorkChoices({ draft, previous, disabled, append }: Props) {
  const { t, locale } = useNoahLocale();
  const [overrides, setOverrides] = useState<Record<string, WorkSide>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [route, setRoute] = useState<{ task: string; names: string[]; picked: string } | null>(null);
  const source = draft.trim() || previous;
  if (!source || source.includes(divisionMark)) return null;
  const { tasks, leads } = workChoices(source, eveParsePainSpeech(source).keepForSelf);
  if (!tasks.length && !leads.length) return null;
  const choices = tasks.map(task => ({ ...task, side: overrides[JSON.stringify(task)] ?? task.side }));
  const searchText = choices.filter(x => x.side === 'agent').map(x => x.label).join('、');
  const checks = leads.filter(x => selected.includes(JSON.stringify(x))).map(x => x.check);
  const active = route?.task === searchText ? route : null;
  const message = divisionDraft(choices, checks, active?.picked);
  function compare() {
    const pool = evePainScopedCards(searchText, cards.cards, { language: locale });
    const matches = eveMatchPainCards({ text: searchText }, pool).filter(x => x.firm && x.coverage >= EVE_PAIN_MIN_COVERAGE && x.card.readOnly);
    setRoute({ task: searchText, names: [...new Set(matches.map(x => x.card.name + ' / ' + x.card.tool))], picked: '' });
  }
  return <details className={css.choices}>
    <summary>{tasks.length ? t('自分でやることと任せること') : t('ほかに試せること')}{leads.length > 0 && <span>{t('手がかり')} {leads.length}</span>}</summary>
    <p>{t('この端末で見つけた候補です。選んだ内容を下書きに加えます。')}</p>
    {choices.map((item, index) => {
      const id = JSON.stringify(tasks[index]);
      return <label key={id} className={css.task}><span dir="auto">{item.label}</span>
        <select aria-label={item.label} disabled={disabled} value={item.side} onChange={e => {
          const value = e.target.value as WorkSide;
          setOverrides(old => ({ ...old, [id]: value }));
        }}>
          <option value="self">{t('自分でやる')}</option><option value="agent">{t('任せる')}</option><option value="hold">{t('保留')}</option>
        </select>
      </label>;
    })}
    {searchText && !active && <button type="button" disabled={disabled} onClick={compare}>{t('使える道具を探す')}</button>}
    {active && (active.names.length ? <label className={css.task}>{t('読み取りの候補')}
      <select value={active.picked} disabled={disabled} onChange={e => setRoute({ ...active, picked: e.target.value })}>
        <option value="">{t('指定しない')}</option>{active.names.map(name => <option key={name}>{name}</option>)}
      </select></label> : <p>{t('合う道具が見つかりません。任せたい工程をEveと設計できます。')}</p>)}
    {leads.map(item => {
      const id = JSON.stringify(item);
      return <label className={css.lead} key={id}>
        <input type="checkbox" disabled={disabled} checked={selected.includes(id)} onChange={() => setSelected(old => old.includes(id) ? old.filter(x => x !== id) : [...old, id])}/>
        <span><strong>{t(item.kind)}</strong><q dir="auto">{item.quote}</q>{t(item.check)}</span>
      </label>;
    })}
    <button className={css.apply} type="button" disabled={disabled || !message} onClick={() => append(message)}>{t('分担案を下書きに追加')}</button>
  </details>;
}
