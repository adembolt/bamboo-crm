"use client";
import { useEffect, useMemo, useState } from "react";

/* Yılbaşı süsü: 15 Aralık – 31 Ocak arası kendiliğinden açılır.
   Kar taneleri ve ışık zinciri tıklamaları engellemez (pointer-events: none),
   yazı ve düğmelerin üstünü kapatmaz; ❄ düğmesiyle kapatılabilir. */
const KEY = "bamboo-yilbasi-kapali";

function inSeason(d = new Date()) {
  const m = d.getMonth() + 1, day = d.getDate();
  return (m === 12 && day >= 15) || (m === 1 && day <= 31);
}

export function SeasonalToggle() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    const id = setTimeout(() => {
      let off = false;
      try { off = localStorage.getItem(KEY) === "1"; } catch {}
      setOn(inSeason() && !off);
    }, 0);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => {
    if (on === null) return;
    document.documentElement.toggleAttribute("data-yilbasi", on);
  }, [on]);
  if (on === null || !inSeason()) return null;
  return (
    <button type="button" className="text-[13px] opacity-80 hover:opacity-100" title={on ? "Yılbaşı süsünü kapat" : "Yılbaşı süsünü aç"}
      onClick={() => { const n = !on; setOn(n); try { localStorage.setItem(KEY, n ? "0" : "1"); } catch {} }}>
      {on ? "❄️" : "☃︎"}
    </button>
  );
}

/** Kar yağışı + ışık zinciri (yalnız <html data-yilbasi> varken görünür) */
export function SeasonalDecor() {
  const flakes = useMemo(() => Array.from({ length: 28 }, (_, i) => {
    const r = (n: number) => { const x = Math.sin(i * 9301 + n * 49297) * 233280; return x - Math.floor(x); };
    return { left: r(1) * 100, size: 8 + r(2) * 10, dur: 14 + r(3) * 16, delay: -r(4) * 30, drift: (r(5) - 0.5) * 60, op: 0.25 + r(6) * 0.3 };
  }), []);
  const bulbs = ["#e63946", "#f4d35e", "#2a9d8f", "#4cc9f0", "#f28482", "#90be6d"];
  return (
    <div className="yilbasi-decor" aria-hidden>
      <div className="yilbasi-lights">
        {Array.from({ length: 40 }, (_, i) => <span key={i} style={{ background: bulbs[i % bulbs.length], animationDelay: `${(i % 6) * 0.35}s` }} />)}
      </div>
      <div className="yilbasi-snow">
        {flakes.map((f, i) => (
          <span key={i} style={{ left: `${f.left}%`, fontSize: f.size, opacity: f.op, animationDuration: `${f.dur}s`, animationDelay: `${f.delay}s`, ["--drift" as string]: `${f.drift}px` }}>❄</span>
        ))}
      </div>
    </div>
  );
}
