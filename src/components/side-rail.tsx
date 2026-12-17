/** Masaüstü sol menü: DIKIDI gibi koyu lacivert, her zaman görünür ve sabit. */
export function SideRail({ children }: { children: React.ReactNode }) {
  return (
    <aside
      className="dk-side print:hidden hidden md:flex md:w-[188px] md:flex-none md:h-[calc(100vh-44px)] md:sticky md:top-[44px] md:overflow-y-auto md:flex-col md:items-stretch py-2"
      aria-label="Menü"
    >
      {children}
    </aside>
  );
}
