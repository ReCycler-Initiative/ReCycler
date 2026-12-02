import { Material } from "@/types";

// Readers for location feature properties, shared by the map popup and the
// chat's location details. Collection spots carry address, opening hours,
// description and materials directly; use case locations carry `fields`.

export const getLocalizedOpeningHours = (
  properties: Record<string, unknown> | undefined,
  locale: string
) => {
  if (!properties) return undefined;

  if (locale === "en") {
    return (properties.opening_hours_en as string | undefined) ??
      (properties.opening_hours_fi as string | undefined);
  }

  return (properties.opening_hours_fi as string | undefined) ??
    (properties.opening_hours_en as string | undefined);
};

export const getLocalizedDescription = (
  properties: Record<string, unknown> | undefined,
  locale: string
) => {
  if (!properties) return undefined;

  if (locale === "en") {
    return (properties.description_en as string | undefined) ??
      (properties.additional_details as string | undefined) ??
      (properties.description_fi as string | undefined);
  }

  return (properties.description_fi as string | undefined) ??
    (properties.additional_details as string | undefined) ??
    (properties.description_en as string | undefined);
};

export const looksLikeHtml = (value: string) => /<\/?[a-z][\s\S]*>/i.test(value);

export type PopupField = { id: string; name: string; field_type: string; order: number | null; value: string[] };

export const parseFeatureFields = (rawFields: unknown): PopupField[] => {
  if (!rawFields) return [];
  if (Array.isArray(rawFields)) return rawFields as PopupField[];
  if (typeof rawFields !== "string") return [];
  try {
    const parsed = JSON.parse(rawFields);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

// Returns "open", "closing_soon" (within 60 min), "closed", or null (no data for today)
export const getOpenStatus = (values: string[]): "open" | "closing_soon" | "closed" | null => {
  const DAY_KEYS = ["su", "ma", "ti", "ke", "to", "pe", "la"]; // JS getDay() order
  const now = new Date();
  const dayKey = DAY_KEYS[now.getDay()];
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const entry = values.find((v) => v.startsWith(dayKey + "|"));
  if (!entry) return null;
  const parts = entry.split("|");
  if (parts[1] === "closed") return "closed";
  if (parts.length < 3) return null;
  const [openH, openM] = parts[1].split(":").map(Number);
  const [closeH, closeM] = parts[2].split(":").map(Number);
  const openMinutes = openH * 60 + openM;
  const closeMinutes = closeH * 60 + closeM;
  if (currentMinutes < openMinutes || currentMinutes >= closeMinutes) return "closed";
  if (currentMinutes >= closeMinutes - 60) return "closing_soon";
  return "open";
};

// Material categories of a collection spot (JSON text or array).
export const parseFeatureMaterials = (rawMaterials: unknown): Material[] => {
  if (!rawMaterials) {
    return [];
  }

  if (Array.isArray(rawMaterials)) {
    return rawMaterials as Material[];
  }

  if (typeof rawMaterials !== "string") {
    return [];
  }

  try {
    const parsed = JSON.parse(rawMaterials);
    return Array.isArray(parsed) ? (parsed as Material[]) : [];
  } catch {
    return [];
  }
};
