import type { Lang } from "@/lib/booking/i18n";

/* Online randevu sayfasındaki ana kategori kartları. CRM'deki kategoriler aynen durur; burada yalnız müşteriye
   kolay seçim için birkaç kategori tek kartta toplanır. Listede olmayan yeni bir kategori kendi kartıyla görünür. */
export type Group = { key: string; img: string; name: Record<Lang, string>; cats: string[] };

export const GROUPS: Group[] = [
  { key: "vucut", img: "vucut", name: { tr: "Vücut Bakımı", en: "Body Care", ru: "Уход за телом" }, cats: ["09e22b8e-2bde-412d-b290-02a04a53a725"] },
  { key: "cilt", img: "cilt", name: { tr: "Cilt Bakımı", en: "Skin Care", ru: "Уход за кожей" }, cats: ["5a139d14-c15f-4b13-9fe5-22be71101131", "c1561f52-8567-4be6-acf6-20e8037ebf67", "c2d5b04a-ed57-44fd-a0a3-7b9e77aa0456", "356a05f9-bd36-4a7b-8773-88e27ed805f8", "576a2367-58b6-4519-b684-aa37e2cfe9e8"] },
  { key: "lazer", img: "lazer", name: { tr: "Lazer Epilasyon", en: "Laser Hair Removal", ru: "Лазерная эпиляция" }, cats: ["4698fcaa-239d-4668-a8c9-39acfc912991", "1ca6d18e-a3e3-4ddf-9fec-516b049b3e8b"] },
  { key: "tirnak", img: "tirnak", name: { tr: "Manikür & Pedikür", en: "Manicure & Pedicure", ru: "Маникюр и педикюр" }, cats: ["55990479-f190-4d71-88c7-59d6667fb177", "5608e10f-8f7b-4e7a-8c4f-cc9f57c2eeaa", "2e35787d-d915-4a31-97e9-9bd6f92ce6f6"] },
  { key: "incelme", img: "incelme", name: { tr: "İncelme & Antiselülit", en: "Slimming & Anti-cellulite", ru: "Коррекция фигуры" }, cats: ["88ce123b-7ecd-4496-a4bb-d4968620fc27"] },
  { key: "spa", img: "spa", name: { tr: "SPA & Wellness", en: "SPA & Wellness", ru: "SPA и Wellness" }, cats: ["d818b074-bc6c-4310-8926-754afb5157d8", "45a105d3-1332-4f30-b8c3-fc43dc50601e"] },
  { key: "kas", img: "kas", name: { tr: "Kaş, Kirpik & Kalıcı Makyaj", en: "Brows, Lashes & Permanent Makeup", ru: "Брови, ресницы, перманент" }, cats: ["79b0a6b8-ed32-4266-bbf6-851539ba8555", "c79b3d0a-571a-49ac-951d-bbc2cd41bbf5"] },
  { key: "agda", img: "agda", name: { tr: "Ağda & İğneli Epilasyon", en: "Waxing & Electrolysis", ru: "Воск и электро\u00ADэпиляция" }, cats: ["0c696a04-b61b-4c86-9896-94b69a4bad2e", "d3ba7195-6c85-47f3-84ca-b0ed73d5e5c8"] },
  // Danışmanlık hizmetleri Cilt Bakımı kartının içinde; "podoloji" sözcüğü sayfada kullanılmaz (Adem, 29.12.2026)
  { key: "ayak", img: "ayak", name: { tr: "Akıllı Ayak Bakımı", en: "Smart Foot Care", ru: "Умный уход за стопами" }, cats: ["5d5f5dd0-3ce9-441d-a29c-91e77df1022d"] },
];
