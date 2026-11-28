// "350 m" or "2,8 km" (decimal separator per locale).
export const formatDistance = (meters: number, locale: string) =>
  meters < 1000
    ? `${Math.round(meters)} m`
    : `${(meters / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })} km`;
