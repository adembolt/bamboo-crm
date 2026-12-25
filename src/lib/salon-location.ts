/* Salonun konumu: CRM WhatsApp sayfasındaki "📍 Konum" düğmesi bunu gönderir.
   Kaynak: Adem'in verdiği Google Maps bağlantısı (Bamboo Beauty Lifes işletme kaydı). */
export const SALON_LOCATION = {
  lat: 36.854988,
  lng: 28.2712605,
  name: "Bamboo Beauty Lifes",
  address: "Marmaris",
  url: "https://maps.app.goo.gl/SRG7TzMb8u44L2Ak7",
} as const;
export const SALON_LOCATION_TEXT = `📍 Bamboo Beauty Lifes — Google Maps\n${SALON_LOCATION.url}`;
