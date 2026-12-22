/* Yılbaşı ağacı: parlayan yıldız, yanıp sönen ışıklar, süsler ve altında hediye paketleri.
   Yalnız <html data-yilbasi> varken görünür (bkz. seasonal.tsx). Saf SVG + CSS animasyonu. */
const LIGHTS: [number, number, string][] = [
  [92, 70, "#ffd54a"], [110, 78, "#ff5d6c"], [128, 70, "#4cc9f0"],
  [80, 104, "#90be6d"], [100, 112, "#ffd54a"], [122, 110, "#ff5d6c"], [142, 102, "#4cc9f0"],
  [70, 140, "#ff5d6c"], [92, 148, "#4cc9f0"], [116, 150, "#ffd54a"], [138, 146, "#90be6d"], [156, 138, "#ff5d6c"],
  [60, 178, "#4cc9f0"], [84, 186, "#ffd54a"], [110, 190, "#ff5d6c"], [136, 186, "#4cc9f0"], [162, 176, "#ffd54a"],
];
const BALLS: [number, number, string][] = [
  [104, 92, "#e63946"], [88, 128, "#f4a261"], [132, 126, "#e63946"], [76, 164, "#c77dff"], [124, 170, "#f4a261"], [150, 160, "#e63946"], [98, 172, "#4cc9f0"],
];

export function XmasTree() {
  return (
    <div className="xmas-tree" aria-hidden>
      <svg viewBox="0 0 220 260" width="100%" style={{ maxWidth: 240 }}>
        <defs>
          <radialGradient id="xt-glow"><stop offset="0" stopColor="#fff6c2" stopOpacity=".95" /><stop offset=".45" stopColor="#ffd54a" stopOpacity=".45" /><stop offset="1" stopColor="#ffd54a" stopOpacity="0" /></radialGradient>
          <linearGradient id="xt-g1" x1="0" x2="1"><stop offset="0" stopColor="#1f7a3e" /><stop offset=".5" stopColor="#2e9a52" /><stop offset="1" stopColor="#1b6b36" /></linearGradient>
          <linearGradient id="xt-g2" x1="0" x2="1"><stop offset="0" stopColor="#1a6a35" /><stop offset=".5" stopColor="#278a48" /><stop offset="1" stopColor="#175d2f" /></linearGradient>
        </defs>
        {/* gövde */}
        <rect x="100" y="200" width="20" height="22" rx="3" fill="#7a4b2a" />
        {/* katlar */}
        <path d="M110 44 L150 96 L132 96 L168 136 L146 136 L182 184 L38 184 L74 136 L52 136 L88 96 L70 96 Z" fill="url(#xt-g2)" />
        <path d="M110 44 L144 92 L126 92 L160 132 L140 132 L174 180 L46 180 L80 132 L60 132 L94 92 L76 92 Z" fill="url(#xt-g1)" />
        {/* sim şeritler */}
        <path d="M84 100 Q112 116 138 98" stroke="#ffe27a" strokeWidth="2" fill="none" opacity=".85" />
        <path d="M70 140 Q112 160 154 138" stroke="#ffe27a" strokeWidth="2" fill="none" opacity=".85" />
        <path d="M56 178 Q110 200 166 176" stroke="#ffe27a" strokeWidth="2" fill="none" opacity=".85" />
        {/* süs topları */}
        {BALLS.map(([x, y, c], i) => <g key={i}><circle cx={x} cy={y} r="5.5" fill={c} /><circle cx={x - 1.8} cy={y - 1.8} r="1.6" fill="#fff" opacity=".7" /></g>)}
        {/* ışıklar */}
        {LIGHTS.map(([x, y, c], i) => <circle key={i} className="xt-light" cx={x} cy={y} r="3" fill={c} style={{ animationDelay: `${(i % 5) * 0.4}s`, color: c }} />)}
        {/* yıldız */}
        <circle className="xt-glow" cx="110" cy="36" r="26" fill="url(#xt-glow)" />
        <path className="xt-star" d="M110 18 L115.3 30.6 L128.8 31.6 L118.5 40.4 L121.7 53.6 L110 46.4 L98.3 53.6 L101.5 40.4 L91.2 31.6 L104.7 30.6 Z" fill="#ffd54a" stroke="#fff3b0" strokeWidth="1.2" />
        {/* hediyeler */}
        <g>
          <rect x="40" y="206" width="40" height="32" rx="3" fill="#e63946" /><rect x="57" y="206" width="6" height="32" fill="#ffd54a" /><rect x="40" y="219" width="40" height="6" fill="#ffd54a" />
          <path d="M60 206 q-12 -12 -16 -2 q4 6 16 2 q12 4 16 -2 q-4 -10 -16 2" fill="#ffd54a" />
        </g>
        <g>
          <rect x="126" y="212" width="34" height="26" rx="3" fill="#4cc9f0" /><rect x="140" y="212" width="6" height="26" fill="#fff" /><rect x="126" y="222" width="34" height="5" fill="#fff" />
          <path d="M143 212 q-10 -10 -13 -1 q3 5 13 1 q10 4 13 -1 q-3 -9 -13 1" fill="#fff" />
        </g>
        <g>
          <rect x="84" y="220" width="30" height="18" rx="3" fill="#c77dff" /><rect x="96" y="220" width="5" height="18" fill="#90be6d" />
          <path d="M98 220 q-8 -8 -11 -1 q3 4 11 1 q8 3 11 -1 q-3 -7 -11 1" fill="#90be6d" />
        </g>
        <g>
          <rect x="164" y="222" width="22" height="16" rx="2" fill="#90be6d" /><rect x="173" y="222" width="4" height="16" fill="#e63946" />
        </g>
        <ellipse cx="110" cy="240" rx="92" ry="5" fill="#000" opacity=".06" />
      </svg>
      <div className="font-display text-green font-semibold text-sm -mt-1">Mutlu Yıllar ✨</div>
    </div>
  );
}
