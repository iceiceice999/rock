import NoahGuidedDetail from './noah-guided-detail';
import NoahPrintQueueRecovery from './noah-print-queue-recovery';
import { AGENT_ID } from '@/toolkits/noah-print-queue/record.mjs';

const RECORD_URL =
  'https://github.com/iceiceice999/rock/blob/main/docs/noah/device-repair-records/2026-12-04-print-queue-recovery-linux.json';
const SOURCE_URL = 'https://github.com/iceiceice999/rock/tree/main/toolkits/noah-print-queue';

/** Noah detail of the first device-repair agent: CUPS print-queue recovery on the person's own PC. */
export default function NoahPrintQueueDetail() {
  return (
    <NoahGuidedDetail
      id={AGENT_ID}
      name="印刷キューの復旧"
      category="機器を直す · プリンター"
      summary="止まった印刷キューを、あなたの PC の CUPS で診断し、本人の承認の後に再開して、試し印刷で直った事を確かめます。"
      overviewTitle="止まった印刷を、診断から試し印刷まで。"
      actionNote="PC で「Sky MCP 接続」と「印刷キューの復旧」を起動してから使います。Noah へのサインインが要ります。"
      facts={['Linux の本物の CUPS で受入済み', 'Mac は未確認', '無料（試し印刷で紙 1 枚）']}
      example="印刷ボタンを押しても紙が出てこない。プリンターの一覧で「一時停止」と出ている。"
      uses={[
        { name: '診断する', description: 'キューの状態、止まった理由、残っている印刷の仕事を読みます。何も書き換えません。' },
        { name: '直す', description: '承認の後に、止まったキューと閉じた受付を再開します。仕事は消しません。' },
        { name: '確かめる', description: '直した後の状態を読み戻し、試し印刷で紙が出るかを本人と確かめます。' },
      ]}
      steps={[
        '印刷機の電源・ケーブル・用紙・紙詰まりを、先に本人が確かめる',
        'PC で「Sky MCP 接続」と「印刷キューの復旧」を起動し、「このPCを接続」を押す',
        '診断 → 内容を見て承認して直す → 試し印刷 → 紙が出たかを答える',
      ]}
      safety={[
        'Agent は紙・カバー・ファームウェアに触れません。印刷機の中の故障は本人が直します。',
        '直す・試し印刷・仕事を消す、は内容を見せた後に、本人の承認で 1 回だけ動きます。',
        '仕事を消すと戻せません。消す仕事の番号を書いた確認の文が無いと動きません。',
        'つながり方は種類（ipp・usb など）だけを読み、印刷機のアドレスは記録に残しません。',
      ]}
      workspace={{ id: 'noah-print-queue', label: 'PCにつないで直す', content: <NoahPrintQueueRecovery /> }}
    >
      <p>
        <a href={RECORD_URL} target="_blank" rel="noopener noreferrer">
          受入の記録（Ubuntu 24.04・CUPS 2.4.7）
        </a>
      </p>
      <p>
        <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
          実装の出典
        </a>{' '}
        ·{' '}
        <a href="https://openprinting.github.io/cups/" target="_blank" rel="noopener noreferrer">
          CUPS（OpenPrinting）
        </a>
      </p>
    </NoahGuidedDetail>
  );
}
