import { noahAgentCharacter } from './noah-agent-character.ts';
import type { NoahLocale } from './noah-i18n.ts';
import { NOAH_CARD_ROLES, type NoahCardRole } from './noah-need-concepts.ts';

type PanelScene = NoahCardRole | 'owner' | 'done' | 'stopped';
type PanelCopy = readonly [label: string, bubble: string, sfx?: string];

/** 場面の文は固定。仕事の本文や成果は渡さない。 */
export const NOAH_PANEL_SCENES = {
  gather: { ja: ['集める', '材料を 集めてる！', 'ペラッ'], en: ['Gather', 'Gathering materials!'], 'zh-CN': ['收集', '正在收集材料！'], ko: ['모으기', '자료를 모으고 있어요!'], es: ['Reunir', '¡Estoy reuniendo material!'], ar: ['جمع', 'أجمع المواد!'] },
  compare: { ja: ['比べる', 'どれがいいか 見比べ中', 'じーっ'], en: ['Compare', 'Comparing the options'], 'zh-CN': ['比较', '正在比较各个选项'], ko: ['비교하기', '어느 게 좋을지 비교 중'], es: ['Comparar', 'Estoy comparando las opciones'], ar: ['مقارنة', 'أقارن بين الخيارات'] },
  explain: { ja: ['説明する', 'わかりやすく まとめてる', 'ふむふむ'], en: ['Explain', 'Making it easier to understand'], 'zh-CN': ['说明', '正在整理得更清楚'], ko: ['설명하기', '이해하기 쉽게 정리 중'], es: ['Explicar', 'Lo estoy explicando de forma sencilla'], ar: ['شرح', 'أبسط الشرح'] },
  make: { ja: ['作る', 'いま 作ってる…！', 'カキカキ'], en: ['Make', 'Making it now…!'], 'zh-CN': ['制作', '正在制作……！'], ko: ['만들기', '지금 만들고 있어요…!'], es: ['Crear', '¡Lo estoy preparando…!'], ar: ['إنشاء', 'أعمل عليه الآن…!'] },
  remind: { ja: ['見張る', 'ちゃんと 見張ってるよ', 'キョロキョロ'], en: ['Watch', 'Keeping an eye on it'], 'zh-CN': ['关注', '我正留意着呢'], ko: ['살펴보기', '계속 지켜보고 있어요'], es: ['Vigilar', 'Lo estoy vigilando'], ar: ['متابعة', 'أتابع الأمر'] },
  act: { ja: ['送る', '送る準備が できた', 'スッ'], en: ['Send', 'Ready to send'], 'zh-CN': ['发送', '已准备好发送'], ko: ['보내기', '보낼 준비가 됐어요'], es: ['Enviar', 'Listo para enviar'], ar: ['إرسال', 'جاهز للإرسال'] },
  owner: { ja: ['あなたの番', 'ここは あなたの番だよ', 'トントン'], en: ['Your turn', 'Over to you'], 'zh-CN': ['轮到你了', '这一步轮到你了'], ko: ['당신 차례', '이제 당신 차례예요'], es: ['Tu turno', 'Ahora te toca a ti'], ar: ['دورك', 'حان دورك الآن'] },
  done: { ja: ['できた', 'できた！', 'ジャーン！'], en: ['Done', 'All done!'], 'zh-CN': ['完成', '完成了！'], ko: ['완료', '다 됐어요!'], es: ['Hecho', '¡Todo listo!'], ar: ['اكتمل', 'انتهينا!'] },
  stopped: { ja: ['止まった', 'ここで 止まったよ', 'シーン…'], en: ['Stopped', 'It stopped here'], 'zh-CN': ['已停止', '在这里停下了'], ko: ['중지', '여기에서 멈췄어요'], es: ['Detenido', 'Se detuvo aquí'], ar: ['توقف', 'توقف العمل هنا'] },
} as const satisfies Record<PanelScene, Record<NoahLocale, PanelCopy>>;

type PanelAgent = { id: string; name: string };
type PanelStep = {
  index: number;
  kind: 'agent' | 'person';
  role: string | null;
  state: 'pending' | 'running' | 'waiting' | 'succeeded' | 'failed';
  agent?: PanelAgent | null;
  wait?: { reason: string } | null;
};

export type NoahPanelRun = {
  state: 'running' | 'waiting' | 'succeeded' | 'failed' | 'stopped';
  current: number;
  steps: readonly PanelStep[];
};

export type NoahWorkPanel = {
  index: number;
  scene: PanelScene;
  state: 'done' | 'now' | 'stopped' | 'next';
  agent: PanelAgent | null;
};

const OWNER_WAITS = new Set(['confirm', 'input', 'connect']);
const agentFields = (agent: PanelAgent | null | undefined) => agent ? { id: agent.id, name: agent.name } : null;

export function noahPanelScene(step: PanelStep): PanelScene {
  if (step.kind === 'person' || (step.state === 'waiting' && step.wait && OWNER_WAITS.has(step.wait.reason))) return 'owner';
  return NOAH_CARD_ROLES.find((role) => role === step.role) ?? 'make';
}

export function noahWorkPanels(run: NoahPanelRun) {
  const total = run.steps.length + 1;
  const finalScene = run.state === 'succeeded' ? 'done' : run.state === 'failed' || run.state === 'stopped' ? 'stopped' : null;
  const panels = run.steps.map((step): NoahWorkPanel => ({
    index: step.index,
    scene: noahPanelScene(step),
    state: step.state === 'succeeded' ? 'done'
      : finalScene === null && run.current === step.index ? 'now'
      : step.state === 'failed' ? 'stopped'
      : 'next',
    agent: agentFields(step.agent),
  }));
  const final: NoahWorkPanel | null = finalScene ? {
    index: run.steps.length,
    scene: finalScene,
    state: finalScene,
    agent: agentFields(run.steps.findLast((step) => step.kind === 'agent')?.agent),
  } : null;
  return { total, panels, final, currentIndex: final ? total : Math.max(1, Math.min(total, run.current + 1)) };
}

const UNKNOWN_LOOK = { base: 'object', hex: '#9AA3AE' } as const;

export function noahPanelLook(agent: PanelAgent | null) {
  if (!agent) return UNKNOWN_LOOK;
  try {
    const character = noahAgentCharacter({ id: agent.id, name: agent.name });
    return { base: character.motif.kind, hex: character.color.hex };
  } catch {
    return UNKNOWN_LOOK;
  }
}
