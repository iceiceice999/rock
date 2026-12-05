import styles from './noah-ltx-motion-guide.module.css';

export default function NoahLtxMotionGuide({ japanese }: { japanese: boolean }) {
  return <section className={styles.guide} aria-labelledby="noah-motion-guide-heading">
    <h2 id="noah-motion-guide-heading">{japanese ? 'こんな用途に使えます' : 'What you can make'}</h2>
    <div className={styles.cards}>
      <figure className={styles.card}>
        <figcaption>
          <h3>{japanese ? '静止画に動きを足す' : 'Animate a still image'}</h3>
          <p>{japanese ? '写真やイラストから、SNSやストーリーに使える短い動画を作れます。' : 'Turn a photo or illustration into a short clip for a post or story.'}</p>
        </figcaption>
        <div className={styles.transition}>
          <div>
            <div className={styles.water} aria-hidden="true"><span className={styles.boat} /></div>
            <span>{japanese ? '紙の舟の画像' : 'Paper boat image'}</span>
          </div>
          <span aria-hidden="true">→</span>
          <div>
            <div className={styles.water} aria-hidden="true"><span className={styles.wake} /><span className={styles.boat} /></div>
            <span>{japanese ? '舟が波紋を残す動画' : 'A clip of the boat leaving ripples'}</span>
          </div>
        </div>
      </figure>
      <figure className={styles.card}>
        <figcaption>
          <h3>{japanese ? 'カメラの動きを試す' : 'Try a camera move'}</h3>
          <p>{japanese ? 'ラフや絵コンテの1枚から、映像の構図やカメラワークを試せます。' : 'Explore framing and camera movement from a sketch or storyboard frame.'}</p>
        </figcaption>
        <div className={styles.camera}>
          <div className={styles.frames} aria-hidden="true">
            <span /><span /><span />
          </div>
          <p>{japanese ? '動きの指示例「カメラがゆっくり寄る」' : 'Example direction: “The camera slowly pushes in.”'}</p>
        </div>
      </figure>
    </div>
  </section>;
}
