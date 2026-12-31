import { chooseEngineWithReason } from './eve-engine-router.ts';
import { orderEveBuildCandidates } from './eve-build-model-select.ts';
import { isNoahPersonalModel, noahCloudNeurons } from './noah-cloud-contract.ts';

export const games = {
  action: { name: 'アクション', title: '星あつめ', rule: '動く星を5つ集めよう', targets: ['steam','roblox','switch'] },
  puzzle: { name: 'パズル', title: '星のペア', rule: '6枚のカードから同じ絵を3組探そう', targets: ['youtube','ios','android'] },
  adventure: { name: 'アドベンチャー', title: '月への小道', rule: '3つの分かれ道を進んで月を目指そう', targets: ['steam','switch','roblox'] },
  chain: { name: '落下・連鎖パズル', title: '星降る荷物庫', rule: '荷物を回して落とし、同じ印を3つつなげて2連鎖しよう', targets: ['youtube','ios','android'] },
  jump: { name: '足場ジャンプ', title: '空の渡り鳥', rule: '跳ぶ強さを選び、雲の上まで登ろう', targets: ['android','ios','steam'] },
  rpg: { name: '探索RPG', title: '風待ちの郵便屋', rule: '港で手紙を受け取り、島を巡って灯台に届けよう', targets: ['steam','roblox','switch'] },
  rhythm: { name: 'リズム', title: '月のリズム', rule: '光が中央に来たら5回タップしよう', targets: ['ios','android','youtube'] },
} as const;
export type Genre = keyof typeof games;
export const destinations = {
  steam: {
    name: 'Steam', engine: 'Godot 4', language: 'GDScript', genre: 'action', source: 'Godot',
    develop: 'GodotでPC版を作り、キーボードとマウスで操作を確かめます。Steamの機能を使う場合はSteamworks SDKを追加します。',
    release: 'Steamworksの登録、本人・税務・銀行情報の確認、作品ごとの費用、ストアとビルドの審査、公開予告期間が必要です。',
    check: '解像度を変えても入力と保存が保たれるか確認する', url: 'https://partner.steamgames.com/doc/gettingstarted/onboarding',
  },
  roblox: {
    name: 'Roblox', engine: 'Roblox Studio', language: 'Luau', genre: 'adventure', source: 'Roblox',
    develop: 'Studioの非公開プロジェクトでLocalScriptを試します。共有する進行データはサーバー側で検証します。',
    release: '公開範囲に応じた年齢・アカウント要件、コンテンツの申告、素材の利用権を確認してください。子ども向け配信には追加条件があります。',
    check: 'PCとタッチの両方で選択と再開を試す', url: 'https://create.roblox.com/docs/production/publishing/publish-games-and-places',
  },
  youtube: {
    name: 'YouTube Playables', engine: 'HTML5 / DOM', language: 'JavaScript', genre: 'puzzle', source: 'Web',
    develop: '試遊版は外部通信なしで動きます。PCで作るPlayables ZIPには公式SDKの起動通知を加えます。一時停止・保存と掲載条件は別途確認します。',
    release: '招待やチャンネル登録などの参加条件を確認してください。SDK対応、年齢区分、権利確認、審査が必要です。',
    check: 'オフライン起動、画面回転、一時停止からの復帰を確認する', url: 'https://developers.google.com/youtube/gaming/playables/developer_portal',
  },
  ios: {
    name: 'iOS', engine: 'SwiftUI', language: 'Swift', genre: 'rhythm', source: 'iOS',
    develop: 'MacのXcodeでiOSアプリを作り、シミュレータでタッチ操作と画面の余白を確認します。',
    release: 'App Store配信にはApple Developer Programへの加入、署名、プライバシー申告、App Reviewが必要です。',
    check: 'セーフエリアとバックグラウンド復帰を確かめる', url: 'https://developer.apple.com/app-store/review/guidelines/',
  },
  android: {
    name: 'Android', engine: 'Android View', language: 'Kotlin', genre: 'puzzle', source: 'Android',
    develop: 'Android StudioとAndroid SDKを用意し、エミュレータで画面サイズとタッチ操作を確認します。',
    release: 'Google Play配信には開発者登録と本人確認、署名、対象APIとポリシーの確認、審査が必要です。新規の個人アカウントにはテスト要件もあります。',
    check: '複数の画面密度とアプリ中断後の復帰を確認する', url: 'https://support.google.com/googleplay/android-developer/answer/14151465?hl=ja',
  },
  switch: {
    name: 'Nintendo Switch', engine: 'Unity', language: 'C#', genre: 'action', source: 'Unity',
    develop: 'UnityのPC向け試作から始めます。Switch専用ビルドは、機種別の承認と対応モジュールがある環境で実行します。実機での確認は別途必要です。',
    release: '開発環境の利用資格とエンジンの利用条件を確認し、販売契約、年齢区分、任天堂の審査を経て配信します。',
    check: 'PCで操作を確認し、承認後に実機の携帯・TVモードで再検証する', url: 'https://developer.nintendo.com/ja/the-process',
  },
} as const;
export type Target = keyof typeof destinations;
export const targetKeys = Object.keys(destinations) as Target[];
export const genreKeys = Object.keys(games) as Genre[];
export type Source = { kind: string; count: number; singleHtml?: boolean; genre?: Genre; title?: string };
export function inspectProject(names: string[], manifest?: string): Source {
  const namesOnly = names.map(name => name.toLowerCase().split(/[\\/]/).pop() || '');
  if (manifest && manifest.length <= 16384) {
    try {
      const data = JSON.parse(manifest);
      if (data?.format === 'eve-game/1' && genreKeys.includes(data.genre) && typeof (data.title??data.spec?.title) === 'string' && (data.title??data.spec?.title).trim()) {
        return { kind: 'Eve', count: names.length, genre: data.genre, title: (data.title??data.spec?.title).trim().slice(0, 48) };
      }
    } catch { /* Treat an unreadable file as unknown. */ }
  }
  const patterns: Record<string, RegExp> = {
    Godot: /^(?:project\.godot|.+\.(?:tscn|gd))$/, Unity: /^(?:projectversion\.txt|.+\.(?:unity|prefab|unitypackage))$/,
    Web: /\.html?$/, Roblox: /\.(?:rbxlx?|rbxmx?|luau)$/, iOS: /\.(?:swift|xcodeproj|pbxproj)$/,
    Android: /^(?:androidmanifest\.xml|build\.gradle(?:\.kts)?|.+\.kt)$/, Unreal: /\.uproject$/,
  };
  const matches = Object.keys(patterns).filter(kind => namesOnly.some(name => patterns[kind].test(name)));
  return { kind: matches.length === 1 ? matches[0] : '不明', count: names.length };
}

export function workModels(port: boolean, local = false) {
  const phases = [
    [port ? '移植元の整理' : '操作の整理', 'extract'],
    [port ? '互換性の確認' : 'ルール設計', 'plan'],
    [port ? '移植の実装' : '実装', 'plan'],
    ['動作の検証', 'classify'],
  ] as const;
  return phases.map(([name, workload]) => {
    const models = orderEveBuildCandidates({ workload, place: local ? 'device' : 'cloud' });
    const selected = chooseEngineWithReason({ candidates: models.map((model, i) => ({
      model, place: local ? 'device' : 'cloud', compute: isNoahPersonalModel(model) ? noahCloudNeurons(1e6, 1e6, model) : i,
    })) });
    return { name, model: selected.model, basis: selected.reason };
  });
}

export function projectPlan(target: Target, genre: Genre, source?: Source, local = false) {
  const d = destinations[target], game = games[genre];
  const webPort = source?.kind === 'Web' && source.singleHtml === true && (target === 'ios' || target === 'android');
  const engine = webPort ? (target === 'ios' ? 'WKWebView' : 'Android WebView') : d.engine;
  const language = webPort ? d.language + ' + HTML' : d.language;
  const transfer = webPort ? '単一HTMLの内容と外部依存を確認し、端末のWebビューに組み込みます。' : source?.kind === 'Eve' ? 'Eve形式の作品名とゲームの種類を引き継ぎ、移植先のひな形を作ります。独自の変更や素材は含みません。'
    : source?.kind === d.source ? '同じ開発環境を使えます。元のプロジェクトのコピーで入力・保存処理を合わせ、ひな形との差分を確認します。'
    : source?.kind === '不明' ? '開発環境を判定できません。移植元の設定ファイルを確認してから、操作と素材を移します。'
    : source ? source.kind + 'のルールと素材を整理し、' + d.engine + 'で操作・描画・保存処理を組み直します。' : '';
  const title = source?.title ?? game.title;
  const steps = [transfer, d.develop, d.check, '素材、コード、名称の利用権と配信条件を確認する'].filter(Boolean);
  const models = workModels(!!source, local);
  const recommendations = '工程別のモデル候補（未実行） ' + models.map(m => m.name + '＝' + (m.model ?? '未選択')).join('、');
  const summary = [d.name + '向けに「' + title + '」を' + (source ? '移植' : '新規制作') + '。', game.name + '。' + game.rule + '。', engine + ' / ' + language + '。', ...steps, recommendations, '公開・課金・外部送信はしない。'].join('\n');
  return { format: 'eve-game/1', target, genre, title, engine, language, webPort: !!webPort, source: source?.kind, transfer, steps, summary,
    models, release: d.release, reference: d.url,
    permissions: { executeSource: false, runModel: false, publish: false, pay: false, transmit: false } };
}
