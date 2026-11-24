// A small shop scene: stock on shelves, boxes with a barcode, a scanner, and a laptop showing sales.
export default function LoginArt({ className = '' }) {
  return (
    <svg viewBox="0 0 560 360" className={className} role="img" aria-label="Boxes, a barcode scanner and a laptop showing sales">
      <defs>
        <linearGradient id="box-top" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#e9b479" /><stop offset="1" stopColor="#d59a5b" /></linearGradient>
        <linearGradient id="box-side" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#c9874a" /><stop offset="1" stopColor="#b4733b" /></linearGradient>
        <linearGradient id="screen" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#24355c" /><stop offset="1" stopColor="#1a2847" /></linearGradient>
        <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stopColor="#fca311" stopOpacity="0.18" /><stop offset="1" stopColor="#fca311" stopOpacity="0" /></radialGradient>
      </defs>

      {/* Shelves in the back */}
      <g opacity="0.35">
        <rect x="70" y="18" width="220" height="8" rx="2" fill="#3a4c74" />
        <rect x="70" y="92" width="220" height="8" rx="2" fill="#3a4c74" />
        <rect x="70" y="18" width="8" height="160" fill="#3a4c74" />
        <rect x="282" y="18" width="8" height="160" fill="#3a4c74" />
        {[[92, 54], [140, 62], [196, 50], [236, 58]].map(([x, y]) => <rect key={x} x={x} y={y} width="40" height={92 - y} rx="3" fill="#7a5a3c" />)}
        {[[96, 132], [150, 126], [210, 136]].map(([x, y]) => <rect key={x} x={x} y={y} width="48" height={170 - y} rx="3" fill="#7a5a3c" />)}
      </g>
      <ellipse cx="400" cy="170" rx="170" ry="120" fill="url(#glow)" />

      {/* Plant */}
      <g>
        <path d="M86 230 C70 180 40 160 18 150 C46 150 82 170 96 214Z" fill="#6f9a52" />
        <path d="M98 226 C96 170 116 132 150 112 C136 146 120 182 108 228Z" fill="#87b064" />
        <path d="M92 228 C64 210 42 214 26 206 C48 196 80 196 100 222Z" fill="#5c8744" />
        <path d="M104 230 C122 196 150 186 176 186 C150 200 128 214 112 234Z" fill="#76a257" />
        <path d="M72 230 h52 l-6 44 h-40z" fill="#e7ebf2" />
        <path d="M72 230 h52 v8 h-52z" fill="#cfd6e2" />
      </g>

      {/* Laptop with a sales chart */}
      <g>
        <path d="M262 92 h214 a10 10 0 0 1 10 10 v136 h-234 v-136 a10 10 0 0 1 10 -10z" fill="#a9b3c6" />
        <rect x="270" y="100" width="208" height="132" rx="4" fill="url(#screen)" />
        <rect x="282" y="112" width="70" height="6" rx="3" fill="#4b5d86" />
        {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={284} y={128 + i * 16} width={44 - i * 4} height="5" rx="2.5" fill="#3d4f78" />)}
        {[[340, 196, 30], [356, 184, 42], [372, 170, 56], [388, 150, 76]].map(([x, y, h]) => <rect key={x} x={x} y={y} width="11" height={h} rx="2" fill="#fca311" />)}
        <line x1="334" y1="226" x2="404" y2="226" stroke="#4b5d86" strokeWidth="2" />
        <circle cx="440" cy="142" r="22" fill="#fca311" />
        <path d="M440 142 L440 120 A22 22 0 0 1 461 148 Z" fill="#14213d" opacity="0.55" />
        <path d="M440 142 L461 148 A22 22 0 0 1 448 162 Z" fill="#fdd38a" />
        {[0, 1, 2].map((i) => <rect key={i} x="420" y={178 + i * 14} width="44" height="6" rx="3" fill="#3d4f78" />)}
        <path d="M238 238 h264 l-14 16 h-236z" fill="#c7cfdd" />
        <rect x="350" y="240" width="40" height="5" rx="2.5" fill="#9aa5ba" />
      </g>

      {/* Boxes */}
      <g>
        <path d="M150 196 l92 -14 l60 22 l-92 16z" fill="url(#box-top)" />
        <path d="M150 196 v62 l60 24 v-62z" fill="url(#box-side)" />
        <path d="M210 220 l92 -16 v60 l-92 18z" fill="#d99c5c" />
        <path d="M188 190 l60 22 v12 l-60 -22z" fill="#f2cf9e" opacity="0.8" />
        <path d="M122 262 l120 -18 l78 30 l-120 20z" fill="url(#box-top)" />
        <path d="M122 262 v74 l78 32 v-74z" fill="url(#box-side)" />
        <path d="M200 294 l120 -20 v72 l-120 22z" fill="#da9d5d" />
        <path d="M160 256 l78 30 v14 l-78 -30z" fill="#f2cf9e" opacity="0.8" />
        {/* Barcode label */}
        <path d="M214 306 l76 -13 v38 l-76 13z" fill="#fff" />
        {[0, 3, 5, 9, 12, 14, 18, 21, 25, 27, 31, 34, 38, 41, 45, 48, 52, 55, 58, 62].map((x, i) => (
          <path key={x} d={`M${220 + x} ${308 - x * 0.17} v${i % 3 ? 22 : 26}`} stroke="#14213d" strokeWidth={i % 4 ? 1.6 : 2.6} />
        ))}
      </g>

      {/* Barcode scanner */}
      <g>
        <path d="M300 300 c-6 -14 4 -28 20 -30 l70 -10 c16 -2 24 10 18 22 l-8 14 c-4 8 -12 12 -22 13 l-34 4 l14 44 c3 10 -4 18 -14 18 h-6 c-6 0 -11 -4 -13 -10z" fill="#1d2b4a" />
        <path d="M320 270 l70 -10 c10 -1 16 4 14 12 l-84 12 c-6 -6 -6 -12 0 -14z" fill="#33456d" />
        <path d="M398 262 l14 -2 c4 0 6 3 5 6 l-6 12 l-16 3z" fill="#fca311" />
        <path d="M338 318 l12 40" stroke="#fca311" strokeWidth="6" strokeLinecap="round" />
      </g>
    </svg>
  );
}
