import type { Knex } from "knex";
import { z } from "zod";

// Most locations one bulk delete or restore may touch
export const MAX_BULK_LOCATIONS = 5000;

export const LocationIdsRequest = z.object({
  ids: z.array(z.string().uuid()).min(1).max(MAX_BULK_LOCATIONS),
});

export const DeletedLocation = z.object({
  id: z.string().uuid(),
  name: z.string().nullable(),
  object_name: z.string().nullable(),
  source_type: z.enum(["manual", "datasource"]),
  deleted_at: z.coerce.date(),
});

// Deleted locations of a use case, most recently deleted first
export const listDeletedLocations = async (
  database: Knex,
  organizationId: string,
  useCaseId: string
): Promise<z.infer<typeof DeletedLocation>[]> => {
  const result = await database.raw(
    `
      SELECT
        l.id,
        l.name,
        o.name AS object_name,
        CASE WHEN l.datasource_id IS NULL THEN 'manual' ELSE 'datasource' END AS source_type,
        l.deleted_at
      FROM recycler.locations l
      INNER JOIN recycler.use_cases uc ON uc.id = l.use_case_id
      LEFT JOIN recycler.objects o ON o.id = l.object_id
      WHERE uc.organization_id = ?::uuid
        AND uc.id = ?::uuid
        AND l.deleted_at IS NOT NULL
      ORDER BY l.deleted_at DESC, l.name;
    `,
    [organizationId, useCaseId]
  );
  return z.array(DeletedLocation).parse(result.rows);
};

export const DeletedLocationDetails = z.object({
  id: z.string().uuid(),
  datasource_name: z.string().nullable(),
  // A point inside the location (areas included), null without a geometry
  lng: z.number().nullable(),
  lat: z.number().nullable(),
  // Feature properties in the shape the map's location details read
  properties: z.record(z.string(), z.unknown()),
});

// Details of one deleted location, null if it isn't a deleted location of
// the use case
export const getDeletedLocationDetails = async (
  database: Knex,
  organizationId: string,
  useCaseId: string,
  locationId: string
): Promise<z.infer<typeof DeletedLocationDetails> | null> => {
  const result = await database.raw(
    `
      SELECT
        l.id,
        ds.name AS datasource_name,
        ST_X(ST_PointOnSurface(l.geom)) AS lng,
        ST_Y(ST_PointOnSurface(l.geom)) AS lat,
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
            ) ORDER BY f."order" NULLS LAST), '[]'::jsonb)
            FROM recycler.location_fields lf
            JOIN recycler.fields f ON f.id = lf.field_id
            WHERE lf.location_id = l.id
          )
        ) AS properties
      FROM recycler.locations l
      INNER JOIN recycler.use_cases uc ON uc.id = l.use_case_id
      LEFT JOIN recycler.objects o ON o.id = l.object_id
      LEFT JOIN recycler.datasources ds ON ds.id = l.datasource_id
      WHERE uc.organization_id = ?::uuid
        AND uc.id = ?::uuid
        AND l.id = ?::uuid
        AND l.deleted_at IS NOT NULL;
    `,
    [organizationId, useCaseId, locationId]
  );
  return result.rows[0] ? DeletedLocationDetails.parse(result.rows[0]) : null;
};

// Both return the ids that changed: ids of another use case or organization,
// and ids already in the wanted state, are left alone.

export const softDeleteLocations = async (
  database: Knex,
  organizationId: string,
  useCaseId: string,
  ids: string[]
): Promise<string[]> => {
  const result = await database.raw(
    `
      UPDATE recycler.locations l
      SET deleted_at = now()
      FROM recycler.use_cases uc
      WHERE l.use_case_id = uc.id
        AND uc.organization_id = ?::uuid
        AND uc.id = ?::uuid
        AND l.id = ANY(?::uuid[])
        AND l.deleted_at IS NULL
      RETURNING l.id;
    `,
    [organizationId, useCaseId, ids]
  );
  return result.rows.map((row: { id: string }) => row.id);
};

export const restoreLocations = async (
  database: Knex,
  organizationId: string,
  useCaseId: string,
  ids: string[]
): Promise<string[]> => {
  const result = await database.raw(
    `
      UPDATE recycler.locations l
      SET deleted_at = NULL
      FROM recycler.use_cases uc
      WHERE l.use_case_id = uc.id
        AND uc.organization_id = ?::uuid
        AND uc.id = ?::uuid
        AND l.id = ANY(?::uuid[])
        AND l.deleted_at IS NOT NULL
      RETURNING l.id;
    `,
    [organizationId, useCaseId, ids]
  );
  return result.rows.map((row: { id: string }) => row.id);
};

// Removes deleted locations for good (their field values go with them).
// Locations that aren't deleted are left alone.
export const purgeLocations = async (
  database: Knex,
  organizationId: string,
  useCaseId: string,
  ids: string[]
): Promise<string[]> => {
  const result = await database.raw(
    `
      DELETE FROM recycler.locations l
      USING recycler.use_cases uc
      WHERE l.use_case_id = uc.id
        AND uc.organization_id = ?::uuid
        AND uc.id = ?::uuid
        AND l.id = ANY(?::uuid[])
        AND l.deleted_at IS NOT NULL
      RETURNING l.id;
    `,
    [organizationId, useCaseId, ids]
  );
  return result.rows.map((row: { id: string }) => row.id);
};
