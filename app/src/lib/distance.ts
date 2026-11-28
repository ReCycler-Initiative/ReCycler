type LatLng = { lat: number; lng: number };

// Great-circle distance in whole meters.
export const distanceMeters = (a: LatLng, b: LatLng) => {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return Math.round(2 * 6371000 * Math.asin(Math.sqrt(h)));
};

// "350 m" or "2,8 km" (decimal separator per locale).
export const formatDistance = (meters: number, locale: string) =>
  meters < 1000
    ? `${Math.round(meters)} m`
    : `${(meters / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })} km`;
