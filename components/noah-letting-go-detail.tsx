import NoahGuidedDetail from './noah-guided-detail';
import NoahLettingGo from './noah-letting-go';
import { AGENT_ID } from '@/toolkits/noah-letting-go/record.mjs';

const PHILOSOPHY_URL = 'https://github.com/iceiceice999/rock/blob/main/docs/noah/letting-go-philosophy.md';
const SOURCE_URL = 'https://github.com/iceiceice999/rock/tree/main/toolkits/noah-letting-go';

/** Noah detail of the letting-go agent: finds what no longer belongs to the person's life, on their own PC. */
export default function NoahLettingGoDetail() {
  return (
    <NoahGuidedDetail
      id={AGENT_ID}
      name="手放す物を見分ける"
      category="暮らし · 片付け"
      summary="PC のファイルを読み、今のあなたがいない物（入らなかったサークルのパンフレット、過ぎた日の案内、同じ物の写し）を見分けて、理由を 1 文ずつ書きます。消さずに、候補のフォルダへ移すだけです。"
      overviewTitle="今の人生に、いらない物を。"
      actionNote="PC で「Sky MCP 接続」と「手放す物を見分ける」を起動してから使います。Noah へのサインインが要ります。"
      facts={['無料', '中身は PC の外へ出ない（既定）', '消さない・いつでも戻せる', 'Mac は未確認']}
      example="大学 1 年の時にもらった、入らなかったテニスサークルの新歓のパンフレットが、書類のフォルダに残っている。"
      uses={[
        { name: '見分ける', description: '書類・ダウンロード・iCloud Drive・Google ドライブ・外付けドライブを読み、手放す・迷う・残す・守るに分けます。ファイルは動かしません。' },
        { name: '移す', description: '手放すの中から、あなたが選んだ物だけを「_手放す候補」へ移します。承認の後に 1 回だけ動きます。' },
        { name: '戻す', description: '移した物は、いつでも元の場所へ戻せます。30 日たったら、消すかをあなたに聞きます。' },
      ]}
      steps={[
        '「今のわたし」（今している事・まだ生きている計画・終わった事）を書く',
        '見る場所を選んで「見分ける」を押す（数千件なら数時間かかります）',
        '手放すの一覧と理由を読み、選んで「移す」を承認する',
      ]}
      safety={[
        'Agent はファイルを消しません。移した記録から、いつでも元に戻せます。消すのはあなたです。',
        '税・契約・身分・健康・他の人の物は「守る」にし、モデルが何と言っても移しません。',
        '中身を読めていない物（雲の上だけにあるファイルなど）は、名前だけで手放すにしません。',
        '判定の既定のモデルは PC の中で動きます。クラウドのモデルは、あなたが選んで確かめた時だけ使います。',
      ]}
      workspace={{ id: 'noah-letting-go', label: 'PCにつないで見分ける', content: <NoahLettingGo /> }}
    >
      <p>
        <a href={PHILOSOPHY_URL} target="_blank" rel="noopener noreferrer">
          「今の人生にいらない」とは何か（見分けの考え方）
        </a>
      </p>
      <p>
        <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
          実装の出典
        </a>
      </p>
    </NoahGuidedDetail>
  );
}
