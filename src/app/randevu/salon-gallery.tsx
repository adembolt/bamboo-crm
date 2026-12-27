"use client";
import { useEffect, useRef, useState } from "react";
import type { Lang } from "@/lib/booking/i18n";

/* Online randevu sayfasının üstündeki salon fotoğrafları: kendiliğinden geçer, parmakla kaydırılır, durdurulabilir.
   Yalnız ekrandaki ve sıradaki fotoğraf indirilir; sayfa açılışı ağırlaşmaz. Dosyalar: public/icons/rv/salon/01…NN.webp */
const COUNT = 14;
const EVERY = 4500;
const L: Record<Lang, { photo: string; prev: string; next: string; pause: string; play: string }> = {
  tr: { photo: "Salonumuzdan fotoğraf", prev: "Önceki fotoğraf", next: "Sonraki fotoğraf", pause: "Geçişi durdur", play: "Geçişi başlat" },
  en: { photo: "Photo of our salon", prev: "Previous photo", next: "Next photo", pause: "Pause slideshow", play: "Play slideshow" },
  ru: { photo: "Фото нашего салона", prev: "Предыдущее фото", next: "Следующее фото", pause: "Остановить показ", play: "Запустить показ" },
};

export function SalonGallery({ lang }: { lang: Lang }) {
  const l = L[lang];
  const [cur, setCur] = useState(0);
  const [seen, setSeen] = useState<Set<number>>(() => new Set([0]));
  const [playing, setPlaying] = useState(true);
  const startX = useRef<number | null>(null);

  const go = (to: number) => {
    const n = (to + COUNT) % COUNT;
    setSeen((s) => new Set([...s, n, (n + 1) % COUNT]));
    setCur(n);
  };

  useEffect(() => {
    // Hareket azaltma açıksa kendiliğinden geçmez; oklar ve kaydırma çalışır
    if (!playing || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const pre = setTimeout(() => setSeen((s) => new Set([...s, (cur + 1) % COUNT])), 1200);
    const id = setTimeout(() => {
      if (document.hidden) return;
      setCur((c) => (c + 1) % COUNT);
    }, EVERY);
    const back = () => { if (!document.hidden) setCur((c) => (c + 1) % COUNT); };
    document.addEventListener("visibilitychange", back);
    return () => { clearTimeout(pre); clearTimeout(id); document.removeEventListener("visibilitychange", back); };
  }, [cur, playing]);

  return (
    <>
      <div
        className="rv-slides"
        onPointerDown={(e) => { startX.current = e.clientX; }}
        onPointerUp={(e) => {
          const dx = startX.current === null ? 0 : e.clientX - startX.current;
          startX.current = null;
          if (Math.abs(dx) > 40) go(cur + (dx < 0 ? 1 : -1));
        }}
        onPointerCancel={() => { startX.current = null; }}
      >
        {Array.from({ length: COUNT }, (_, i) => (seen.has(i) || i === cur) && (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={i} src={`/icons/rv/salon/${String(i + 1).padStart(2, "0")}.webp`} alt={i === cur ? `${l.photo} ${i + 1}` : ""} aria-hidden={i !== cur} className={i === cur ? "on" : ""} draggable={false} fetchPriority={i === 0 ? "high" : "auto"} />
        ))}
      </div>
      <div className="rv-ctl">
        <button type="button" aria-label={l.prev} onClick={() => go(cur - 1)}>‹</button>
        <button type="button" aria-label={playing ? l.pause : l.play} onClick={() => setPlaying(!playing)}>
          <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden>{playing ? <path d="M2 1h3v10H2zM7 1h3v10H7z" /> : <path d="M2 1l9 5-9 5z" />}</svg>
        </button>
        <button type="button" aria-label={l.next} onClick={() => go(cur + 1)}>›</button>
      </div>
    </>
  );
}
