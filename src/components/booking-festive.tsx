import type { Lang } from "@/lib/booking/i18n";

/* Online randevu sayfası için Noel ve yılbaşı süsü.
   15 Aralık – 31 Ocak arası (İstanbul saatiyle) kendiliğinden görünür, sonra kendiliğinden kalkar (Adem, 27.12.2026).
   Noel tebriği 7 Ocak'a kadar (Ortodoks Noeli), sonra yalnız yeni yıl dileği yazar.
   Süsler tıklamayı engellemez ve formun üstüne binmez; yalnız geniş ekranlarda kenarlarda ağaç ve süs topları çıkar.
   Hareketi azaltma tercihi olan cihazlarda kar ve sallanma durur. */

const TREE = "https://www.bamboobeautylifes.com/wp-content/uploads/2026/11/xm-tree2-2026.webp";
const TREE_W = 560, TREE_H = 1107, TREE_CENTER = 0.64;

export function inFestiveSeason(now = new Date()) {
  const [m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", month: "numeric", day: "numeric" })
    .formatToParts(now).filter((p) => p.type !== "literal").map((p) => Number(p.value));
  return (m === 12 && d >= 15) || m === 1;
}

function nextYear(now = new Date()) {
  const y = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric" }).format(now));
  const m = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", month: "numeric" }).format(now));
  return m === 12 ? y + 1 : y;
}

const GREETING: Record<Lang, (y: number) => { title: string; text: string }> = {
  tr: (y) => ({ title: "Mutlu Noeller & Mutlu Yıllar!", text: `${y}'ye ışıl ışıl girin ✨ Yılbaşı döneminde yerler hızla doluyor, randevunuzu şimdiden ayırın.` }),
  en: (y) => ({ title: "Merry Christmas & Happy New Year!", text: `Step into ${y} glowing ✨ Holiday spots fill up fast, so book your visit early.` }),
  ru: (y) => ({ title: "С Рождеством и Новым годом!", text: `Встречайте ${y} сияющими ✨ В праздники места быстро заканчиваются — записывайтесь заранее.` }),
};

const GREETING_JAN: Record<Lang, (y: number) => { title: string; text: string }> = {
  tr: (y) => ({ title: "Mutlu Yıllar!", text: `${y}'ye ışıl ışıl başlayın ✨ Kendinize ayıracağınız zamanı şimdiden planlayın.` }),
  en: (y) => ({ title: "Happy New Year!", text: `Start ${y} glowing ✨ Plan some time for yourself.` }),
  ru: (y) => ({ title: "С Новым годом!", text: `Начните ${y} год сияющими ✨ Запланируйте время для себя.` }),
};

/** 8–31 Ocak: Noel geçti, yalnız yeni yıl dileği */
function lateJanuary(now = new Date()) {
  const [m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", month: "numeric", day: "numeric" })
    .formatToParts(now).filter((p) => p.type !== "literal").map((p) => Number(p.value));
  return m === 1 && d > 7;
}

/** Formun üstündeki tebrik kartı */
export function FestiveGreeting({ lang }: { lang: Lang }) {
  if (!inFestiveSeason()) return null;
  const g = (lateJanuary() ? GREETING_JAN : GREETING)[lang](nextYear());
  return (
    <section className="rv-greet" aria-label={g.title}>
      <span className="rv-greet-icon" aria-hidden>🎄</span>
      <div className="min-w-0">
        <b className="block text-[15px]">{g.title}</b>
        <span className="text-sm opacity-90">{g.text}</span>
      </div>
      <span className="rv-greet-icon hidden sm:block" aria-hidden>🎁</span>
    </section>
  );
}

function Tree({ h, side }: { h: number; side: "left" | "right" }) {
  const halfW = Math.round(h * (TREE_W * TREE_CENTER) / TREE_H);
  const half = { width: halfW, height: h, backgroundImage: `url(${TREE})`, backgroundSize: `auto ${h}px`, backgroundRepeat: "no-repeat", backgroundPosition: "left top" } as const;
  return (
    <div className={`rv-tree rv-tree-${side}`}>
      <div className="rv-tree-img flex">
        <div style={half} />
        <div style={{ ...half, transform: "scaleX(-1)" }} />
      </div>
    </div>
  );
}

const BAUBLES = [
  { x: 6, len: 90, c1: "#ff6b6b", c2: "#9b1c1c", size: 34, delay: 0 },
  { x: 11, len: 150, c1: "#ffe08a", c2: "#b8860b", size: 26, delay: 0.6 },
  { x: 16, len: 60, c1: "#7ee0c3", c2: "#1f6f5c", size: 22, delay: 1.1 },
  { x: 84, len: 70, c1: "#ffe08a", c2: "#b8860b", size: 24, delay: 0.3 },
  { x: 89, len: 130, c1: "#ff6b6b", c2: "#9b1c1c", size: 32, delay: 0.9 },
  { x: 94, len: 80, c1: "#9ad0ff", c2: "#2b5d8a", size: 22, delay: 1.4 },
];

/** Sayfanın arka planı: ışık zinciri, kar, kenarlarda ağaç ve süs topları */
export function FestiveBackdrop() {
  if (!inFestiveSeason()) return null;
  const r = (i: number, n: number) => { const x = Math.sin(i * 9301 + n * 49297) * 233280; return x - Math.floor(x); };
  const flakes = Array.from({ length: 22 }, (_, i) => ({ left: r(i, 1) * 100, size: 8 + r(i, 2) * 9, dur: 16 + r(i, 3) * 16, delay: -r(i, 4) * 30, drift: (r(i, 5) - 0.5) * 60, op: 0.35 + r(i, 6) * 0.3 }));
  const bulbs = ["#e63946", "#f4d35e", "#2a9d8f", "#4cc9f0", "#f28482", "#90be6d"];
  return (
    <div className="rv-festive" aria-hidden>
      <div className="rv-glow" />
      <div className="rv-lights">
        {Array.from({ length: 36 }, (_, i) => <span key={i} style={{ background: bulbs[i % bulbs.length], color: bulbs[i % bulbs.length], animationDelay: `${(i % 6) * 0.35}s` }} />)}
      </div>
      {BAUBLES.map((b, i) => (
        <div key={i} className="rv-bauble" style={{ left: `${b.x}%`, animationDelay: `${b.delay}s` }}>
          <span className="rv-bauble-string" style={{ height: b.len }} />
          <span className="rv-bauble-cap" />
          <span className="rv-bauble-ball" style={{ width: b.size, height: b.size, background: `radial-gradient(circle at 32% 30%, #fff 0 6%, ${b.c1} 18%, ${b.c2} 100%)`, boxShadow: `0 0 18px ${b.c1}66` }} />
        </div>
      ))}
      <Tree h={420} side="left" />
      <Tree h={300} side="right" />
      <div className="rv-snow">
        {flakes.map((f, i) => (
          <span key={i} style={{ left: `${f.left}%`, fontSize: f.size, opacity: f.op, animationDuration: `${f.dur}s`, animationDelay: `${f.delay}s`, ["--drift" as string]: `${f.drift}px` }}>❄</span>
        ))}
      </div>
    </div>
  );
}
