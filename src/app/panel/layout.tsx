import Link from "next/link";
import { requireSession, staffAllowedPath } from "@/lib/auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { BambooLogo } from "@/components/logo";
import { UpdateBanner } from "@/components/update-banner";
import { Nav } from "@/components/nav";
import { RefreshButton } from "@/components/refresh-button";
import { SeasonalDecor, SeasonalToggle } from "@/components/seasonal";
import { SideRail } from "@/components/side-rail";
import { MobileShell } from "@/components/mobile-shell";
import { logout } from "@/app/login/actions";
import { LangProvider } from "@/lib/i18n/client";
import { LangSwitch } from "@/components/lang-switch";
import { getLang, getT } from "@/lib/i18n/server";

export default async function PanelLayout({ children }: LayoutProps<"/panel">) {
  const { user, profile } = await requireSession();
  const isStaff = profile?.role === "staff";
  if (isStaff && !staffAllowedPath((await headers()).get("x-bamboo-path") ?? "")) redirect("/panel/takvim");
  const lang = await getLang(), t = await getT();
  return (
    <LangProvider lang={lang}>
    {/* DIKIDI gibi üstte koyu şerit: salon adı solda, kullanıcı ve dil sağda (masaüstü) */}
    <header className="dk-top print:hidden hidden md:flex items-center gap-4 h-[44px] px-4 sticky top-0 z-[45]">
      <Link href="/panel/takvim" className="flex items-center gap-2.5 min-w-0" title={t("Takvime dön")} aria-label={`Bamboo Beauty Lifes — ${t("Takvime dön")}`}>
        <BambooLogo size={30} />
        <span className="font-display font-bold text-[17px] whitespace-nowrap">Bamboo Beauty Lifes</span>
        <span className="opacity-70 whitespace-nowrap">— MARMARİS</span>
      </Link>
      <div className="ml-auto flex items-center gap-3">
        <SeasonalToggle />
        <RefreshButton compact />
        <LangSwitch className="dk-lang" />
        <a href="/sifre-yenile" className="text-[12px] opacity-75 hover:opacity-100 hover:underline whitespace-nowrap">{t("Şifre değiştir")}</a>
        <form action={logout} className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-full grid place-items-center text-[12px] font-bold bg-[#3fa65a] text-white" aria-hidden>{(profile?.full_name || user.email || "?").trim().charAt(0).toUpperCase()}</span>
          <span className="text-[13px] whitespace-nowrap max-w-[160px] truncate" title={user.email ?? ""}>{profile?.full_name || user.email}</span>
          <button className="text-[12px] opacity-75 hover:opacity-100 hover:underline" type="submit">{t("Çıkış")}</button>
        </form>
      </div>
    </header>
    <div className="panel-scroll flex-1 flex flex-col md:flex-row min-h-0">
      <SideRail>
        <Nav staffMode={isStaff} />
      </SideRail>
      <MobileShell drawer={<>
        <RefreshButton />
        <Nav vertical staffMode={isStaff} />
        <form action={logout} className="grid gap-2 border-t border-line pt-3 px-1">
          <div className="text-xs text-muted truncate">{profile?.full_name || user.email}</div>
          <LangSwitch />
          <a href="/sifre-yenile" className="text-[12px] text-muted hover:underline">{t("Şifre değiştir")}</a>
          <button className="btn ghost sm w-full" type="submit">{t("Çıkış")}</button>
        </form>
      </>} />
      <main className="flex-1 min-w-0 px-3 py-3 pb-28 md:px-3 md:py-3 md:pb-3"><UpdateBanner />{children}</main>
    </div>
    <SeasonalDecor />
    </LangProvider>
  );
}
