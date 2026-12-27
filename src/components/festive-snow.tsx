"use client";
import { useEffect, useRef } from "react";

/* Online randevu sayfasında yukarıdan aşağı süzülen, ışıldayan kar (15 Aralık – 31 Ocak, Adem 27.12.2026).
   Sayfanın önünde yağar ama dokunmayı engellemez. Kristaller bir kez çizilip kopyalanır, saniyede 30 kare,
   sekme gizliyken durur (Safari ve telefon pili yorulmasın). Hareketi azaltma tercihinde hiç yağmaz. */

type Flake = { x: number; y: number; r: number; v: number; sway: number; ph: number; rot: number; vr: number; tw: number; sp: number; kind: number };
const TAU = Math.PI * 2;

function canvas(size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return { c, g: c.getContext("2d")!, m: size / 2 };
}

/** Altı kollu buz kristali; krem zeminde seçilsin diye buz mavisi kenar, içi beyaz */
function crystal(branches: number[], tip: number) {
  const { c, g, m } = canvas(96);
  g.translate(m, m);
  g.lineCap = "round";
  const arm = m * 0.8;
  const draw = (width: number, color: string) => {
    g.strokeStyle = color; g.lineWidth = width;
    for (let i = 0; i < 6; i++) {
      g.save(); g.rotate((i * TAU) / 6); g.beginPath();
      g.moveTo(0, 0); g.lineTo(0, -arm);
      for (const b of branches) { const l = arm * tip * (1.15 - b); g.moveTo(-l * 0.87, -arm * b - l * 0.5); g.lineTo(0, -arm * b); g.lineTo(l * 0.87, -arm * b - l * 0.5); }
      g.stroke(); g.restore();
    }
  };
  g.shadowColor = "rgba(96,140,190,.55)"; g.shadowBlur = 7;
  draw(6.5, "#8fb4dc");
  g.shadowBlur = 0;
  draw(2.8, "#ffffff");
  return c;
}

/** Yumuşak kar tanesi / altın sim */
function orb(inner: string, mid: string, outer: string) {
  const { c, g, m } = canvas(48);
  const grd = g.createRadialGradient(m, m, 0, m, m, m);
  grd.addColorStop(0, inner); grd.addColorStop(0.35, mid); grd.addColorStop(1, outer);
  g.fillStyle = grd; g.fillRect(0, 0, 48, 48);
  return c;
}

/** Dört uçlu ışık parıltısı */
function glint() {
  const { c, g, m } = canvas(96);
  const grd = g.createRadialGradient(m, m, 0, m, m, m);
  grd.addColorStop(0, "rgba(255,255,255,1)"); grd.addColorStop(0.12, "rgba(255,236,180,.95)"); grd.addColorStop(0.5, "rgba(232,184,84,.4)"); grd.addColorStop(1, "rgba(232,184,84,0)");
  g.fillStyle = grd;
  g.beginPath(); g.moveTo(m, 0);
  g.quadraticCurveTo(m, m, 96, m); g.quadraticCurveTo(m, m, m, 96); g.quadraticCurveTo(m, m, 0, m); g.quadraticCurveTo(m, m, m, 0);
  g.fill();
  g.globalAlpha = 0.7; g.beginPath(); g.arc(m, m, m * 0.3, 0, TAU); g.fill();
  return c;
}

export function FestiveSnow() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    const g = el?.getContext("2d");
    if (!el || !g) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sprites = [
      crystal([0.42, 0.7], 0.42), crystal([0.6], 0.5), crystal([0.3, 0.52, 0.74], 0.34),
      orb("rgba(255,255,255,1)", "rgba(196,218,242,.85)", "rgba(150,185,225,0)"),
      orb("rgba(255,250,232,1)", "rgba(230,190,104,.85)", "rgba(214,168,72,0)"),
    ];
    const star = glint();
    let w = 0, h = 0, dpr = 1, raf = 0, last = 0;
    let flakes: Flake[] = [];
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const make = (top: boolean): Flake => {
      const p = Math.random();
      const kind = p < 0.42 ? Math.floor(Math.random() * 3) : p < 0.78 ? 3 : 4;
      const r = kind < 3 ? rnd(6, 12) : kind === 3 ? rnd(2.5, 5) : rnd(2, 3.6);
      return { x: Math.random() * w, y: top ? -20 : Math.random() * h, r, v: 16 + r * rnd(2, 3.4), sway: rnd(8, 26), ph: rnd(0, TAU), rot: rnd(0, TAU), vr: rnd(-0.5, 0.5), tw: rnd(0, TAU), sp: rnd(0.9, 2.1), kind };
    };
    const size = () => {
      const nw = window.innerWidth, nh = window.innerHeight;
      // Telefonda adres çubuğu gizlenince yalnız yükseklik biraz değişir; kar baştan başlamasın
      const fresh = nw !== w;
      w = nw; h = nh; dpr = Math.min(window.devicePixelRatio || 1, 2);
      el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
      if (fresh) flakes = Array.from({ length: Math.round(Math.min(84, Math.max(34, w / 13))) }, () => make(false));
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now - last < 31) return;
      const dt = Math.min(0.08, (now - last) / 1000); last = now;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.y += f.v * dt; f.ph += dt * 0.7; f.rot += f.vr * dt; f.tw += f.sp * dt;
        if (f.y > h + 20) { flakes[i] = make(true); continue; }
        const x = f.x + Math.sin(f.ph) * f.sway, wave = (Math.sin(f.tw) + 1) / 2;
        const c = Math.cos(f.rot) * dpr, s = Math.sin(f.rot) * dpr;
        g.setTransform(c, s, -s, c, x * dpr, f.y * dpr);
        g.globalAlpha = 0.62 + 0.38 * wave;
        g.drawImage(sprites[f.kind], -f.r, -f.r, f.r * 2, f.r * 2);
        // Işığı yakaladığı an kısa bir parıltı
        const flash = Math.max(0, (wave - 0.86) / 0.14);
        if (flash > 0 && f.kind !== 3) {
          const R = (f.kind === 4 ? f.r * 4 : f.r * 1.5) * (0.6 + 0.4 * flash);
          g.setTransform(dpr, 0, 0, dpr, x * dpr, f.y * dpr);
          g.globalAlpha = flash;
          g.drawImage(star, -R, -R, R * 2, R * 2);
        }
      }
      g.globalAlpha = 1;
    };
    const run = () => {
      cancelAnimationFrame(raf);
      if (still.matches) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, el.width, el.height); return; }
      if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); }
    };
    size(); run();
    window.addEventListener("resize", size);
    document.addEventListener("visibilitychange", run);
    still.addEventListener("change", run);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", size); document.removeEventListener("visibilitychange", run); still.removeEventListener("change", run); };
  }, []);
  return <canvas ref={ref} className="rv-snow" aria-hidden />;
}
