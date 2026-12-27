import { materialNameMatches } from "@/lib/material-translations";
import db from "@/services/db";
import type { ChatLocation, Material } from "@/types";
import {
  NEAREST_LIMIT,
  rankBySearchTerms,
  searchTerms,
  type LocationFinder,
} from "./location-search";

// Address field values are [street, postal code, city]; collection spots
// have the address as text already.
const formatAddress = (value: unknown) =>
  Array.isArray(value)
    ? value.filter(Boolean).join(", ") || null
    : typeof value === "string" && value.trim()
      ? value
      : null;

type LocationRow = {
  id: string | number;
  name: string;
  type_name: string | null;
  lng: number;
  lat: number;
  address: unknown;
  properties: Record<string, unknown> | null;
  distance?: number;
};

const toChatLocation = (row: LocationRow): ChatLocation => ({
  id: String(row.id),
  name: row.name,
  address: formatAddress(row.address),
  typeName: row.type_name,
  lng: Number(row.lng),
  lat: Number(row.lat),
  ...(row.properties && { properties: row.properties }),
  ...(row.distance !== undefined && { distanceMeters: Math.round(Number(row.distance)) }),
});

// Columns shared by both queries. Areas get a point inside them.
const LOCATION_COLUMNS = `
  l.id,
  l.name,
  o.name AS type_name,
  ST_X(ST_PointOnSurface(l.geom)) AS lng,
  ST_Y(ST_PointOnSurface(l.geom)) AS lat,
  addr.value AS address,
  jsonb_build_object(
    'id', l.id,
    'name', l.name,
    'object_name', o.name,
    'fields', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', f.id,
        'name', f.name,
        'field_type', f.field_type,
        'order', f."order",
        'value', coalesce(lf.value, '[]'::jsonb)
      )), '[]'::jsonb)
      FROM recycler.location_fields lf
      JOIN recycler.fields f ON f.id = lf.field_id
      WHERE lf.location_id = l.id
    )
  ) AS properties`;

const LOCATION_JOINS = `
  LEFT JOIN recycler.objects o ON o.id = l.object_id
  LEFT JOIN LATERAL (
    SELECT lf.value
    FROM recycler.location_fields lf
    JOIN recycler.fields f ON f.id = lf.field_id
    WHERE lf.location_id = l.id AND f.field_type = 'address'
    ORDER BY f."order" NULLS LAST
    LIMIT 1
  ) addr ON true`;

// The point an ST_Distance / <-> query measures from.
const USER_POINT = "ST_SetSRID(ST_MakePoint(?, ?), 4326)::geography";

// Locations of a configured use case (recycler.locations).
export function createUseCaseLocationFinder(
  useCaseId: string,
  userLocation?: { lat: number; lng: number }
): LocationFinder {
  return {
    async search(queries) {
      const terms = searchTerms(queries);
      if (terms.length === 0) return [];

      // Rough filter in SQL (any term), exact ranking in JS. The terms have
      // no diacritics, so they are stripped from the searched text too.
      const result = await db.raw(
        `SELECT ${LOCATION_COLUMNS}
         FROM recycler.locations l
         ${LOCATION_JOINS}
         WHERE l.use_case_id = ?::uuid
           AND l.deleted_at IS NULL
           AND l.geom IS NOT NULL
           AND translate(lower(l.name || ' ' || coalesce(addr.value::text, '')), 'äöåéü', 'aoaeu')
               LIKE ANY (?::text[])
         LIMIT 200`,
        // Terms are plain letters and digits, so they need no LIKE escaping.
        [useCaseId, terms.map((term) => `%${term}%`)]
      );
      return rankBySearchTerms((result.rows as LocationRow[]).map(toChatLocation), terms);
    },

    async nearest(choices) {
      if (!userLocation) return null;

      const point = USER_POINT;
      const choiceFilter =
        choices.length > 0
          ? `AND EXISTS (
               SELECT 1
               FROM recycler.location_fields lf
               JOIN recycler.fields f ON f.id = lf.field_id
               WHERE lf.location_id = l.id
                 AND f.field_type = 'multi_select'
                 AND jsonb_exists_any(lf.value, ?::text[])
             )`
          : "";

      const result = await db.raw(
        `SELECT ${LOCATION_COLUMNS},
           ST_Distance(l.geom::geography, ${point}) AS distance
         FROM recycler.locations l
         ${LOCATION_JOINS}
         WHERE l.use_case_id = ?::uuid
           AND l.deleted_at IS NULL
           AND l.geom IS NOT NULL
           ${choiceFilter}
         ORDER BY l.geom::geography <-> ${point}
         LIMIT ${NEAREST_LIMIT}`,
        [
          userLocation.lng,
          userLocation.lat,
          useCaseId,
          ...(choices.length > 0 ? [choices] : []),
          userLocation.lng,
          userLocation.lat,
        ]
      );
      return (result.rows as LocationRow[]).map(toChatLocation);
    },
  };
}

const COLLECTION_SPOT_COLUMNS = `
  s.id,
  s.name,
  NULL AS type_name,
  ST_X(s.geom) AS lng,
  ST_Y(s.geom) AS lat,
  concat_ws(', ', nullif(s.address, ''), nullif(trim(concat_ws(' ', s.postal_code, s.post_office)), '')) AS address,
  jsonb_build_object(
    'id', s.id,
    'name', s.name,
    'address', s.address,
    'postal_code', s.postal_code,
    'post_office', s.post_office,
    'materials', s.materials,
    'additional_details', s.additional_details,
    'description_fi', s.description_fi,
    'description_en', s.description_en,
    'opening_hours_fi', s.opening_hours_fi,
    'opening_hours_en', s.opening_hours_en
  ) AS properties`;

// The kierrätys.info collection spots the /recycler demo shows
// (recycler.collection_spots). They have no fields, only material categories,
// so nearest() filters by the categories named in `choices`.
export function createCollectionSpotFinder(
  materials: Material[],
  userLocation?: { lat: number; lng: number }
): LocationFinder {
  return {
    async search(queries) {
      const terms = searchTerms(queries);
      if (terms.length === 0) return [];

      const result = await db.raw(
        `SELECT ${COLLECTION_SPOT_COLUMNS}
         FROM recycler.collection_spots s
         WHERE s.geom IS NOT NULL
           AND translate(lower(concat_ws(' ', s.name, s.address, s.postal_code, s.post_office)), 'äöåéü', 'aoaeu')
               LIKE ANY (?::text[])
         LIMIT 500`,
        [terms.map((term) => `%${term}%`)]
      );
      return rankBySearchTerms((result.rows as LocationRow[]).map(toChatLocation), terms);
    },

    async nearest(choices) {
      if (!userLocation) return null;

      // Category names (Finnish or English) to codes; materials is a JSON
      // text column like [{"code":103,"name":"Paperi"}]. The model sometimes
      // copies the code from the prompt list ("Portable batteries (code: 110)").
      const codes = [
        ...new Set(
          choices.flatMap((choice) => {
            const listedCode = choice.match(/\((?:code|koodi):\s*(\d+)\)/i)?.[1];
            return materials
              .filter((m) =>
                listedCode ? m.code === Number(listedCode) : materialNameMatches(m, choice)
              )
              .map((m) => m.code);
          })
        ),
      ];
      // Unrecognised categories must not silently turn into "any location":
      // that would offer places that do not accept the item.
      if (choices.length > 0 && codes.length === 0) return [];
      const materialFilter =
        codes.length > 0
          ? `AND EXISTS (
               SELECT 1 FROM jsonb_array_elements(s.materials::jsonb) m
               WHERE (m->>'code')::int = ANY (?::int[])
             )`
          : "";

      const result = await db.raw(
        `SELECT ${COLLECTION_SPOT_COLUMNS},
           ST_Distance(s.geom::geography, ${USER_POINT}) AS distance
         FROM recycler.collection_spots s
         WHERE s.geom IS NOT NULL
           ${materialFilter}
         ORDER BY s.geom::geography <-> ${USER_POINT}
         LIMIT ${NEAREST_LIMIT}`,
        [
          userLocation.lng,
          userLocation.lat,
          ...(codes.length > 0 ? [codes] : []),
          userLocation.lng,
          userLocation.lat,
        ]
      );
      return (result.rows as LocationRow[]).map(toChatLocation);
    },
  };
}
