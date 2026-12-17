/** Masaüstü sol menü: her zaman görünür ve sabit (fareyle açılan sürüm, takvimin ilk sütununa
 *  ulaşmayı zorlaştırdığı için kaldırıldı). */
export function SideRail({ children }: { children: React.ReactNode }) {
  return (
    <aside
      className="print:hidden hidden md:flex md:w-52 md:flex-none md:border-r border-line bg-surface md:h-screen md:sticky md:top-0 md:overflow-y-auto md:flex-col md:items-stretch gap-3 px-3 py-4"
      aria-label="Menü"
    >
      {children}
    </aside>
  );
}
