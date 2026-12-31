import type { SupportIdea } from '@/lib/eve-support';

// A small edition for each kind of work.
function Landscape() {
  return (
    <>
      <path fill="#ffb452" d="M0 0h160v96H0z" />
      <path fill="#ff9239" d="M0 32h160v64H0z" />
      <path fill="#f76a23" d="M0 46h160v50H0z" />
      <circle cx="105" cy="40" r="22" fill="#fff2ce" />
      <path
        fill="#c94725"
        d="M0 42 20 40 36 51 56 49 69 54 85 50 96 54 129 48 160 36V96H0z"
      />
      <path
        fill="#793526"
        d="M0 38q12-5 29 2l20 12 16 2 24 8 43-1 28-6v41H0z"
      />
      <path fill="#ff9452" d="M0 63h160v33H0z" />
      <path
        stroke="#ffe0a4"
        strokeLinecap="round"
        strokeWidth="1.6"
        d="M71 65h47m-18 3h18m-25 3h13m-5 3h10m-6 4h8m-13 4h14m-11 4h5M26 67h38m-19 5h29m-18 4h10"
      />
      <path
        fill="#2b2425"
        d="M0 49q11 0 24 8l12 6 18 3-54 5zm160 1-23 8-17 9 16 1 24 4zM0 96V70l32 5 32 7 30 1 19 6 28-10 19-2v19z"
      />
      <path
        stroke="#2b2425"
        strokeWidth="1.4"
        fill="none"
        d="M36 25q3-1 6 2 1-4 6-5m4-6q3 0 5 2 2-4 5-4m-3 16q2-1 5 2 1-3 5-4"
      />
    </>
  );
}
function Film() {
  return (
    <>
      <g transform="translate(52 14) rotate(12 80 56)">
        <rect width="162" height="116" rx="6" fill="#9c4820" stroke="#da8546" />
        <path d="M0 16h162v84H0z" fill="#fc8843" />
        <path d="M12 97 102 16h17L29 97z" fill="#ffb865" />
        <Perforation />
      </g>
      <g transform="translate(17 30) rotate(-10 89 60)">
        <rect
          width="178"
          height="122"
          rx="6"
          fill="#211f20"
          stroke="#837062"
          strokeWidth="1.5"
        />
        <Perforation front />
        <g transform="translate(9 15) scale(1 .955)">
          <Landscape />
        </g>
      </g>
    </>
  );
}
function Perforation({ front = false }: { front?: boolean }) {
  return (
    <g fill={front ? '#ffe2b2' : '#ffa75e'}>
      {[5, front ? 111 : 105].map((y) => (
        <g key={y}>
          {Array.from({ length: front ? 14 : 13 }, (_, i) => (
            <rect key={i} x={8 + 12 * i} y={y} width="6" height="6" rx="1.5" />
          ))}
        </g>
      ))}
    </g>
  );
}
function Book() {
  return (
    <g transform="rotate(-9 110 100)" strokeLinejoin="round">
      <path
        fill="#c44c14"
        stroke="#ec7724"
        strokeWidth="5"
        d="M15 47q50-9 98 16 47-27 98-15v92q-50-12-98 14-38-24-98-14z"
      />
      <path
        fill="#ffd29c"
        d="M22 36q47-5 91 23 45-27 91-22v93q-50-5-91 18-41-24-91-18z"
      />
      <path fill="#fff0d6" d="M30 26q42-1 83 33v87q-40-30-83-28z" />
      <path fill="#ffdfac" d="M113 59q33-28 82-35v94q-45 1-82 28z" />
      <path fill="#fc742f" d="M164 32q9-3 18-5v56l-9-5-9 11z" />
      <g fill="none" stroke="#ad5b36" strokeWidth="2.5" strokeLinecap="round">
        {[0, 11, 22, 33, 44].map((i) => (
          <path
            key={i}
            transform={'translate(0 ' + i + ')'}
            d="M44 54q27 4 52 21"
          />
        ))}
        <path d="M128 105q18-12 51-18m-51 30q18-11 42-16" />
      </g>
    </g>
  );
}
function Portfolio() {
  return (
    <g transform="rotate(-10 110 92)" strokeLinejoin="round">
      <path
        fill="#ca4d1c"
        d="M17 50q0-10 11-10h58l16 16h96q10 0 10 10v73H17z"
      />
      <g transform="rotate(15 114 80)">
        <rect x="58" y="23" rx="6" width="127" height="111" fill="#ffeac5" />
        <path
          fill="none"
          stroke="#9a5b36"
          strokeLinecap="round"
          strokeWidth="4"
          d="M76 41h40M76 56h71M76 67h42"
        />
        <circle cx="160" cy="45" r="12" fill="#fc742f" />
      </g>
      <path
        fill="#ff973b"
        stroke="#ffc572"
        strokeWidth="2"
        d="M18 142 9 75q0-10 9-10h66l17 12h96q7 0 8 7l8 59q1 10-10 10H30q-11 0-12-11z"
      />
      <rect x="35" y="88" width="54" height="18" rx="4" fill="#ffebc0" />
      <path
        fill="none"
        stroke="#984d27"
        strokeWidth="3"
        strokeLinecap="round"
        d="M42 97h30"
      />
    </g>
  );
}
function Home() {
  return (
    <g transform="rotate(-8 115 90)" strokeLinejoin="round">
      <circle cx="167" cy="55" r="38" fill="#ff983e" />
      <path fill="#e4672c" d="M25 146v-62l55-56 60 55v63z" />
      <path fill="#ffe7bd" d="M24 146V85l54-55 51 55v61z" />
      <path fill="#f48b35" d="M129 85h70v61h-70z" />
      <path fill="#a53a14" d="M76 24h72l61 62h-82z" />
      <path
        fill="none"
        stroke="#fc7d30"
        strokeLinecap="round"
        strokeWidth="10"
        d="M14 87 76 26l55 58"
      />
      <path
        fill="#623327"
        d="M60 146v-44a15 15 0 0 1 30 0v44zM144 99h15v23h-15zm24 0h15v23h-15z"
      />
      <circle cx="76" cy="66" r="9" fill="#ff983e" />
    </g>
  );
}
export default function SupportPrint({
  category,
}: {
  category: SupportIdea['category'];
}) {
  return (
    <svg
      viewBox="0 0 228 176"
      width="228"
      height="176"
      aria-hidden="true"
      focusable="false"
    >
      {category === 'film' ? (
        <Film />
      ) : category === 'business' ? (
        <Portfolio />
      ) : category === 'study' ? (
        <Book />
      ) : (
        <Home />
      )}
    </svg>
  );
}
