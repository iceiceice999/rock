import Link from 'next/link';
export default function NoahBusinessEntry() {
  return (
    <section
      aria-labelledby="business-si-title"
      style={{
        maxWidth: 960,
        margin: '16px auto',
        padding: '24px',
        border: '1px solid var(--border, #dedee4)',
        borderRadius: 20,
      }}
    >
      <p style={{ fontSize: 15, margin: '0 0 8px', opacity: 0.7 }}>
        法人の仕事を整理する
      </p>
      <h2 id="business-si-title" style={{ fontSize: 22, margin: '0 0 12px' }}>
        siの導入準備を、ここから。
      </h2>
      <p style={{ fontSize: 17, lineHeight: 1.8, margin: '0 0 16px' }}>
        作業の回数と時間から、業務の整理票と研修で聞くことを作ります。会員登録なし・無料で使えます。
      </p>
      <Link
        href="/noah/business-si"
        style={{
          display: 'inline-block',
          padding: '12px 16px',
          background: '#614595',
          color: '#fff',
          borderRadius: 12,
          textDecoration: 'none',
          fontSize: 17,
        }}
      >
        導入準備票をつくる
      </Link>
    </section>
  );
}
