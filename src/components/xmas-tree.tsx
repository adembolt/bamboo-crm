"use client";
import { useEffect, useRef, useState } from "react";

/* Yılbaşı ağacı: web sitesindeki ağacın aynısı (xm-tree2-2026). Sitedeki görsel ekranın kenarına
   yaslandığı için sağ yarısı kesik; burada sol yarısı aynalanarak ağaç tam gösterilir.
   Boyu, sayfayı kaydırmaya gerek bırakmadan kalan boşluğu dolduracak şekilde ayarlanır.
   Yalnız <html data-yilbasi> varken görünür (bkz. seasonal.tsx). İnternet yoksa kendini gizler. */
const TREE = "https://www.bamboobeautylifes.com/wp-content/uploads/2026/11/xm-tree2-2026.webp";
const W = 560, H = 1107, CENTER = 0.64;            // görsel boyutu ve ağacın orta çizgisi (yıldız)
const HALF = (W * CENTER) / H;                       // yarım ağacın en/boy oranı

export function XmasTree() {
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(300);
  const [ok, setOk] = useState(true);
  useEffect(() => {
    const img = new Image();
    img.onerror = () => setOk(false);
    img.src = TREE;
    const fit = () => {
      const el = ref.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const avail = window.innerHeight - (top - window.scrollY) - 24;
      const maxByWidth = ((el.parentElement?.clientWidth ?? 240) - 24) / (2 * HALF);   // sütuna sığsın
      setH(Math.max(150, Math.round(Math.min(avail, maxByWidth, 560))));
    };
    fit();
    const t = setTimeout(fit, 400), t2 = setTimeout(fit, 1500);
    window.addEventListener("resize", fit);
    return () => { clearTimeout(t); clearTimeout(t2); window.removeEventListener("resize", fit); };
  }, []);
  if (!ok) return null;
  const halfW = Math.round(h * HALF);
  const half = { width: halfW, height: h, backgroundImage: `url(${TREE})`, backgroundSize: `auto ${h}px`, backgroundRepeat: "no-repeat", backgroundPosition: "left top" } as const;
  return (
    <div ref={ref} className="xmas-tree" aria-hidden>
      <div className="xmas-tree-img flex">
        <div style={half} />
        <div style={{ ...half, transform: "scaleX(-1)" }} />
      </div>
    </div>
  );
}
