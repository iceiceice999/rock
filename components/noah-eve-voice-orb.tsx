import { useId } from 'react';
import styles from './noah-eve-voice-orb.module.css';

const CLOUD_SHAPES = {
  haze:
    'M 0 120 C 12 120 17 112 31 113 C 43 114 45 122 57 123 C 69 124 73 115 86 114 C 101 113 106 119 116 122 C 130 126 136 115 149 114 C 162 113 169 120 178 125 C 190 132 201 124 210 119 C 221 113 231 115 239 122 C 247 129 257 130 266 124 C 277 117 287 115 298 117 C 311 119 316 127 328 127 C 342 127 348 120 360 120 L 360 180 L 0 180 Z',
  middle:
    'M 0 150 C 10 148 17 137 28 136 C 39 135 43 141 49 147 C 54 135 62 125 73 127 C 84 129 86 139 92 145 C 99 138 105 133 113 136 C 124 140 125 150 136 151 C 147 152 151 139 161 135 C 171 131 178 139 184 146 C 194 143 199 131 211 130 C 226 129 234 142 241 148 C 250 138 258 128 271 131 C 284 134 285 145 295 150 C 307 155 317 143 326 140 C 339 135 350 141 360 149 L 360 180 L 0 180 Z',
  close:
    'M 0 167 C 10 165 16 157 26 155 C 36 153 43 160 48 166 C 53 154 61 145 72 146 C 83 147 86 158 92 165 C 100 156 109 151 119 154 C 130 157 132 166 143 168 C 154 170 158 160 167 156 C 175 153 179 160 184 164 C 194 158 201 148 212 149 C 224 150 227 160 233 168 C 242 157 252 150 263 153 C 275 156 276 167 286 169 C 297 171 303 160 314 159 C 326 158 331 167 341 169 C 350 171 355 167 360 165 L 360 180 L 0 180 Z',
};

const CLOUD_PUFFS = [
  [12, 141, 12, 4],
  [55, 128, 20, 9],
  [108, 146, 14, 5],
  [149, 132, 28, 7],
  [203, 144, 15, 4],
  [251, 126, 23, 9],
  [305, 141, 17, 6],
  [348, 129, 12, 6],
] as const;

function TiledCloud({ shape }: { shape: string }) {
  return (
    <>
      <path d={shape} />
      <path d={shape} transform="translate(360 0)" />
    </>
  );
}

function TiledCloudPuffs() {
  const puffs = CLOUD_PUFFS.map(([cx, cy, rx, ry], index) => (
    <ellipse key={index} cx={cx} cy={cy} rx={rx} ry={ry} />
  ));

  return (
    <>
      <g>{puffs}</g>
      <g transform="translate(360 0)">{puffs}</g>
    </>
  );
}

export function EveVoiceOrb({ speaking, paused }: { speaking: boolean; paused: boolean }) {
  const cloudFilterId = `eve-voice-cloud-${useId().replace(/:/g, '')}`;
  const cloudFloorId = `${cloudFilterId}-floor`;
  const className = [styles.orb, speaking && styles.speaking, paused && styles.paused]
    .filter(Boolean)
    .join(' ');

  return (
    <svg
      className={className}
      viewBox="0 0 180 180"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={cloudFloorId} x1="0" x2="0" y1="135" y2="180" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f9fbff" />
          <stop offset="58%" stopColor="#eaf2ff" />
          <stop offset="100%" stopColor="#cbdcfc" />
        </linearGradient>
        <filter
          id={cloudFilterId}
          x="-4%"
          y="-12%"
          width="108%"
          height="124%"
          colorInterpolationFilters="sRGB"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.014 0.038"
            numOctaves="3"
            seed="13"
            result="cloudNoise"
          />
          <feColorMatrix
            in="cloudNoise"
            type="matrix"
            values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0.24 0.24 0.24 0 0"
            result="cloudTexture"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="cloudNoise"
            scale="12"
            xChannelSelector="R"
            yChannelSelector="G"
            result="cloudContours"
          />
          <feGaussianBlur in="cloudContours" stdDeviation="1" result="softClouds" />
          <feComposite in="cloudTexture" in2="SourceGraphic" operator="in" result="cloudHighlights" />
          <feBlend in="softClouds" in2="cloudHighlights" mode="screen" />
        </filter>
      </defs>

      <g className={styles.cloudHaze}>
        <TiledCloud shape={CLOUD_SHAPES.haze} />
      </g>

      <g className={styles.cloudMiddle} filter={`url(#${cloudFilterId})`}>
        <TiledCloud shape={CLOUD_SHAPES.middle} />
      </g>

      <g className={styles.cloudWisps}>
        <TiledCloudPuffs />
      </g>

      <g className={styles.cloudClose} fill={`url(#${cloudFloorId})`}>
        <TiledCloud shape={CLOUD_SHAPES.close} />
      </g>
    </svg>
  );
}
