"use client";
/* Yılbaşı ağacı: web sitesindekiyle aynı görsel (bamboobeautylifes.com) ve aynı altın ışıltı.
   Yalnız <html data-yilbasi> varken görünür (bkz. seasonal.tsx). İnternet yoksa görsel kendini gizler. */
const TREE = "https://www.bamboobeautylifes.com/wp-content/uploads/2026/11/xm-tree2-2026.webp";

export function XmasTree() {
  return (
    <div className="xmas-tree" aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={TREE} alt="" loading="lazy" className="xmas-tree-img" onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = "none"; }} />
    </div>
  );
}
