"use client";
import { useRef, useState } from "react";
import { usePathname } from "next/navigation";

/** Masaüstü sol menü: normalde sola kapalı (yalnız ince bir şerit görünür); fare sol kenara gelince
 *  içeriğin ÜSTÜNE açılır, fare çekilince ya da bir sayfaya gidilince kapanır. İçerik alanı daralmaz. */
export function SideRail({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pathname = usePathname();
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) { setLastPath(pathname); setOpen(false); } // sayfa değişince kapan
  const enter = () => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(true), 80); };
  const leave = () => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(false), 250); };
  return (
    <div
      className="print:hidden hidden md:block fixed left-0 top-0 h-screen z-[60]"
      onMouseEnter={enter}
      onMouseLeave={leave}
    >
      <aside
        className={`relative h-screen w-52 flex flex-col items-stretch gap-3 px-3 py-4 overflow-y-auto bg-surface border-r border-line transition-transform duration-200 ease-out ${open ? "translate-x-0 shadow-2xl" : "-translate-x-[196px]"}`}
        aria-label="Menü"
      >
        {children}
      </aside>
      {/* kapalıyken görünen ince şerit (fareyle yaklaşınca menü açılır) */}
      <div aria-hidden className={`absolute top-0 left-0 h-screen w-3 border-r border-line bg-surface grid place-items-center text-muted text-[10px] transition-opacity ${open ? "opacity-0 pointer-events-none" : "opacity-100"}`}>›</div>
    </div>
  );
}
