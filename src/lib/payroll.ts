import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, StaffPayScheme } from "@/lib/database.types";
import { workWindows, offBlocks, weekdayOf, toMin, type SchedRow, type DayHourRow, type OffRow } from "@/lib/schedule";
import { addDays, todayIso } from "@/lib/format";

/* Personel hak edişi — DIKIDI maaş şemalarıyla aynı mantık:
   kendi satışları % (hizmet/ürün, indirim ve malzeme düşülebilir) + şirket satışları % + oluşturduğu randevulardan prim %
   + çalıştığı gün başına sabit ücret; günlük garanti varsa gün toplamı garantinin altına düşmez.
   Şeması olmayan personel için eski staff.pay_percent / product_percent kullanılır. */

export type PayLine = {
  byDay: { day: string; total: number; worked: boolean }[]; own: number; company: number; booking: number; fixed: number; guarantee: number;
  /** sabit aylık maaşın bu döneme düşen kısmı (takvim gününe oranla) */ salary: number;
  /** kendi getirdiği müşteriden ek prim */ clientBonus: number;
  /** kiracı: kendi müşterilerinden aldığı hizmet cirosu (tamamı kendisinin; salon gelirine girmez, "Ödenecek"e dahil değil) */ tenantRevenue: number;
  /** kiracı: bu cironun salonun POS'una kartla gelen kısmı (salon kiracıya borçlu) */ tenantCard: number;
  /** kiracı: kart kesintisinin (POS + KDV) kiracıya düşen payı */ tenantCardCost: number;
  total: number; serviceSales: number; productSales: number; days: number; scheme: StaffPayScheme | null;
  /** dönemde yapılan paket seansı sayısı */ packageSessions: number };

type Item = { staff_id: string | null; kind: string; qty: number; unit_price: number; total: number; material_cost: number; unit_cost: number; sale_date: string; author: string | null; owner: string | null; cardRatio: number };

const r2 = (n: number) => Math.round(n * 100) / 100;
const daysInMonth = (d: string) => new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0)).getUTCDate();

export async function computePayroll(supabase: SupabaseClient<Database>, from: string, to: string): Promise<Map<string, PayLine>> {
  const [{ data: staff }, { data: schemes }, itemsRes, { data: settings }, { data: sched }, { data: dayRows }, { data: offs }] = await Promise.all([
    supabase.from("staff").select("id, pay_percent, product_percent, schedule_mode, is_active, left_at"),
    supabase.from("staff_pay_schemes").select("*").order("valid_from", { ascending: false }),
    supabase.from("sale_items").select("staff_id, kind, qty, unit_price, total, material_cost, unit_cost, product:products(cost_price), visit_item:visit_items(booked_by_staff_id), sale:sales!inner(sale_date, visit_id, total, payments:sale_payments(method, amount), customer:customers(owner_staff_id), visit:visits!sales_visit_id_fkey(items:visit_items(booked_by_staff_id)))").gte("sale.sale_date", from).lte("sale.sale_date", to).limit(20000),
    supabase.from("settings").select("open_time, close_time").eq("id", 1).single(),
    supabase.from("staff_schedules").select("staff_id, weekday, start_time, end_time"),
    supabase.from("staff_day_hours").select("staff_id, day, start_time, end_time").gte("day", from).lte("day", to),
    supabase.from("staff_time_off").select("staff_id, starts_at, ends_at").eq("kind", "off").lte("starts_at", `${to}T23:59:59+03:00`).gte("ends_at", `${from}T00:00:00+03:00`),
  ]);

  // Randevuyu oluşturan: DIKIDI'den gelen kalemde booked_by_staff_id; CRM'de ziyareti açan kullanıcının personel kaydı
  type Raw = { staff_id: string | null; kind: string; qty: number; unit_price: number; total: number; material_cost: number; unit_cost: number | null; product: { cost_price: number | null } | null; visit_item: { booked_by_staff_id: string | null } | null; sale: { sale_date: string; visit_id: string | null; total: number; payments: { method: string; amount: number }[] | null; customer: { owner_staff_id: string | null } | null; visit: { items: { booked_by_staff_id: string | null }[] } | null } };
  const raw = (itemsRes.data ?? []) as unknown as Raw[];
  const visitAuthor = (r: Raw) => r.visit_item?.booked_by_staff_id ?? r.sale.visit?.items?.find((i) => i.booked_by_staff_id)?.booked_by_staff_id ?? null;
  const visitIds = [...new Set(raw.filter((r) => !visitAuthor(r) && r.sale.visit_id).map((r) => r.sale.visit_id!))];
  const creatorStaff = new Map<string, string>();
  if (visitIds.length) {
    const { data: vs } = await supabase.from("visits").select("id, created_by").in("id", visitIds.slice(0, 2000));
    const profIds = [...new Set((vs ?? []).map((v) => v.created_by).filter(Boolean) as string[])];
    const { data: profs } = profIds.length ? await supabase.from("profiles").select("id, staff_id").in("id", profIds) : { data: [] };
    const p2s = new Map((profs ?? []).map((p) => [p.id, p.staff_id]));
    for (const v of vs ?? []) { const s = v.created_by ? p2s.get(v.created_by) : null; if (s) creatorStaff.set(v.id, s); }
  }
  const items: Item[] = raw.map((r) => ({
    staff_id: r.staff_id, kind: r.kind, qty: Number(r.qty), unit_price: Number(r.unit_price), total: Number(r.total), material_cost: Number(r.material_cost ?? 0),
    unit_cost: Number(r.unit_cost ?? r.product?.cost_price ?? 0), owner: r.sale.customer?.owner_staff_id ?? null,
    // satışın kartla ödenen oranı (karışık ödemede kalemlere orantılı dağıtılır)
    cardRatio: (() => { const pays = r.sale.payments ?? []; const all = pays.reduce((a, p) => a + Number(p.amount), 0); const card = pays.filter((p) => p.method === "card").reduce((a, p) => a + Number(p.amount), 0); return all > 0 ? Math.min(1, card / all) : 0; })(),
    sale_date: r.sale.sale_date, author: visitAuthor(r) ?? (r.sale.visit_id ? creatorStaff.get(r.sale.visit_id) ?? null : null),
  })).filter((i) => i.kind === "service" || i.kind === "product" || i.kind === "package");

  const open = toMin(String(settings?.open_time ?? "10:00").slice(0, 5)), close = toMin(String(settings?.close_time ?? "21:00").slice(0, 5));
  const schedRows = (sched ?? []) as SchedRow[], dayHourRows = (dayRows ?? []) as DayHourRow[], offRows = (offs ?? []) as OffRow[];
  const today = todayIso();
  const days: string[] = []; for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const schemeFor = (staffId: string, day: string) => (schemes ?? []).find((s) => s.staff_id === staffId && s.valid_from <= day) as StaffPayScheme | undefined;

  const workedCache = new Map<string, boolean>();
  const worked = (staffId: string, mode: string | null, day: string) => {
    const k = `${staffId}|${day}`; if (workedCache.has(k)) return workedCache.get(k)!;
    const w = workWindows(staffId, weekdayOf(day), schedRows, open, close, { mode, date: day, rows: dayHourRows });
    const mins = w.reduce((s, [a, b]) => s + (b - a), 0);
    const off = offBlocks(staffId, day, offRows).reduce((s, o) => s + (o.b - o.a), 0);
    const v = mins > 0 && off < mins; workedCache.set(k, v); return v;
  };

  const byDay = new Map<string, Item[]>();
  for (const i of items) byDay.set(i.sale_date, [...(byDay.get(i.sale_date) ?? []), i]);

  /* Paket seansları: paket satışında kimseye prim yazılmadıysa (satış kalemlerinde personel yok), personel primini
     her yapılan seanstan alır. Seans değeri = paketin ödenen fiyatı ÷ seans sayısı; o ziyaretteki paket
     işlemlerine eşit bölünür. Paket satışında personele prim yazıldıysa seanslardan ayrıca prim çıkmaz (çift ödeme olmasın). */
  const { data: sessRows } = await supabase.from("visit_items")
    .select("staff_id, visit_id, status, package:customer_packages!inner(id, price_paid, total_sessions, sale_id), visit:visits!inner(visit_date, status)")
    .not("package_id", "is", null).gte("visit.visit_date", from).lte("visit.visit_date", to).limit(5000);
  type Sess = { staff_id: string | null; visit_id: string; status: string; package: { id: string; price_paid: number; total_sessions: number; sale_id: string | null }; visit: { visit_date: string; status: string } };
  const sess = ((sessRows ?? []) as unknown as Sess[]).filter((r) => r.status !== "cancelled" && r.status !== "no_show" && ["arrived", "completed"].includes(r.visit.status) && Number(r.package.total_sessions) > 0);
  const pkgSaleIds = [...new Set(sess.map((r) => r.package.sale_id).filter(Boolean) as string[])];
  const pkgSale = new Map<string, { staffed: boolean; cardRatio: number }>();
  if (pkgSaleIds.length) {
    const { data: ps } = await supabase.from("sales").select("id, items:sale_items(staff_id, kind), payments:sale_payments(method, amount)").in("id", pkgSaleIds);
    for (const x of (ps ?? []) as unknown as { id: string; items: { staff_id: string | null; kind: string }[]; payments: { method: string; amount: number }[] }[]) {
      const all = x.payments.reduce((a, p) => a + Number(p.amount), 0), card = x.payments.filter((p) => p.method === "card").reduce((a, p) => a + Number(p.amount), 0);
      pkgSale.set(x.id, { staffed: x.items.some((i) => i.staff_id && i.kind !== "balance"), cardRatio: all > 0 ? Math.min(1, card / all) : 0 });
    }
  }
  const perVisitPkg = new Map<string, number>();
  for (const r of sess) perVisitPkg.set(`${r.visit_id}|${r.package.id}`, (perVisitPkg.get(`${r.visit_id}|${r.package.id}`) ?? 0) + 1);
  const sessByDay = new Map<string, { staff_id: string; value: number; cardRatio: number }[]>();
  for (const r of sess) {
    if (!r.staff_id) continue;
    const info = r.package.sale_id ? pkgSale.get(r.package.sale_id) : undefined;
    if (info?.staffed) continue;
    const value = Number(r.package.price_paid) / Number(r.package.total_sessions) / (perVisitPkg.get(`${r.visit_id}|${r.package.id}`) ?? 1);
    const d = r.visit.visit_date;
    sessByDay.set(d, [...(sessByDay.get(d) ?? []), { staff_id: r.staff_id, value, cardRatio: info?.cardRatio ?? 0 }]);
  }

  const out = new Map<string, PayLine>();
  for (const s of staff ?? []) {
    const line: PayLine = { byDay: [], own: 0, company: 0, booking: 0, fixed: 0, guarantee: 0, salary: 0, clientBonus: 0, tenantRevenue: 0, tenantCard: 0, tenantCardCost: 0, total: 0, serviceSales: 0, productSales: 0, days: 0, scheme: null, packageSessions: 0 };
    for (const day of days) {
      if (s.left_at && day > s.left_at) continue; // işten ayrıldıktan sonra hak ediş yok
      const its = byDay.get(day) ?? [];
      const sc = schemeFor(s.id, day);
      const tenant = sc?.model === "tenant";
      if (sc) line.scheme = sc;
      const isWorked = day <= today && worked(s.id, s.schedule_mode, day);
      let dayOwn = 0, dayComp = 0, dayBook = 0, dayFixed = 0, daySalary = 0, dayBonus = 0;
      for (const i of its) {
        const isProd = i.kind === "product";
        const gross = i.unit_price * i.qty, net = i.total;
        // kiracının hizmet cirosu salonun değil: başkasının şirket %'sine ve randevu primine girmez
        const itemTenant = !isProd && !!i.staff_id && schemeFor(i.staff_id, day)?.model === "tenant";
        if (i.staff_id === s.id) { if (isProd) line.productSales += net; else line.serviceSales += net; }
        if (!sc) {
          if (i.staff_id === s.id) dayOwn += net * Number(isProd ? s.product_percent : s.pay_percent) / 100;
          continue;
        }
        if (i.staff_id === s.id) {
          if (tenant && !isProd) { // hizmet cirosunun tamamı kiracının; kartla gelen kısım salondan alacağı, kesintinin payı ondan düşer
            line.tenantRevenue += net;
            const card = net * i.cardRatio;
            line.tenantCard += card;
            line.tenantCardCost += card * (Number(sc.card_fee_percent) + Number(sc.card_vat_percent)) / 100 * Number(sc.card_cost_share) / 100;
            continue;
          }
          // ürün: kâr payı modelinde satış (indirim düşülmüş) − alış maliyeti üzerinden
          const base = isProd
            ? (sc.product_profit_share ? Math.max(0, net - i.unit_cost * i.qty) : (sc.product_deduct_discount ? net : gross))
            : Math.max(0, (sc.service_deduct_discount ? net : gross) - (sc.service_deduct_materials ? i.material_cost : 0));
          // kartla ödenen kısımdan önce kesinti (ör. %20) düşülür, yüzde kalan üzerinden
          const cardCut = 1 - i.cardRatio * Number(sc.card_deduct_percent ?? 0) / 100;
          dayOwn += base * cardCut * Number(isProd ? sc.product_percent : sc.service_percent) / 100;
          if (!isProd && Number(sc.own_client_bonus) && i.owner === s.id) dayBonus += net * cardCut * Number(sc.own_client_bonus) / 100;
        }
        if (itemTenant) continue;
        const cp = Number(isProd ? sc.company_product_percent : sc.company_service_percent);
        if (cp && !(sc.company_exclude_own && i.staff_id === s.id) && (!sc.company_only_on_shift || isWorked)) dayComp += (sc.company_deduct_discount ? net : gross) * cp / 100;
        const bp = Number(isProd ? sc.booking_product_percent : sc.booking_service_percent);
        if (bp && i.author === s.id && !(sc.booking_exclude_own && i.staff_id === s.id)) dayBook += net * bp / 100;
      }
      // paket seansları (seans değeri üzerinden kendi hizmet %'si)
      for (const ps of sessByDay.get(day) ?? []) {
        if (ps.staff_id !== s.id) continue;
        line.serviceSales += ps.value; line.packageSessions += 1;
        if (!sc) { dayOwn += ps.value * Number(s.pay_percent) / 100; continue; }
        if (tenant) { line.tenantRevenue += ps.value; continue; }
        const cut = 1 - ps.cardRatio * Number(sc.card_deduct_percent ?? 0) / 100;
        dayOwn += ps.value * cut * Number(sc.service_percent) / 100;
      }
      if (sc && isWorked) dayFixed = Number(sc.daily_wage);
      if (sc && Number(sc.monthly_salary) && day <= today) daySalary = Number(sc.monthly_salary) / daysInMonth(day);
      if (isWorked) line.days++;
      const dayTotal = dayOwn + dayComp + dayBook + dayFixed + daySalary + dayBonus;
      const g = sc && isWorked && Number(sc.daily_guarantee) > dayTotal ? Number(sc.daily_guarantee) - dayTotal : 0;
      if (dayTotal + g > 0 || isWorked) line.byDay.push({ day, total: r2(dayTotal + g), worked: isWorked });
      line.own += dayOwn; line.company += dayComp; line.booking += dayBook; line.fixed += dayFixed; line.guarantee += g; line.salary += daySalary; line.clientBonus += dayBonus;
    }
    line.total = r2(line.own + line.company + line.booking + line.fixed + line.guarantee + line.salary + line.clientBonus);
    line.own = r2(line.own); line.company = r2(line.company); line.booking = r2(line.booking); line.fixed = r2(line.fixed); line.guarantee = r2(line.guarantee);
    line.salary = r2(line.salary); line.clientBonus = r2(line.clientBonus); line.tenantRevenue = r2(line.tenantRevenue); line.tenantCard = r2(line.tenantCard); line.tenantCardCost = r2(line.tenantCardCost);
    line.serviceSales = r2(line.serviceSales); line.productSales = r2(line.productSales);
    out.set(s.id, line);
  }
  return out;
}
