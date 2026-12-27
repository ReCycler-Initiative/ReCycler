import type { Knex } from "knex";
import { z } from "zod";

// What deleting a field would take with it
export const FieldUsage = z.object({
  // Locations that hold a value for the field
  location_count: z.coerce.number(),
  // Deleted locations that hold one: a restored location would come back
  // without it
  deleted_location_count: z.coerce.number(),
  // Data sources that map a source property to the field
  datasource_count: z.coerce.number(),
});

export type FieldUsageCounts = z.infer<typeof FieldUsage>;

export const isFieldInUse = (usage: FieldUsageCounts) =>
  usage.location_count > 0 || usage.deleted_location_count > 0 || usage.datasource_count > 0;

// A value counts when it holds something: null, "", [], {} and arrays of
// only those are left out, as the location editor saves them for empty fields
const HAS_VALUE = `
  lf.value IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(lf.value) = 'array' THEN lf.value ELSE jsonb_build_array(lf.value) END
    ) AS element(item)
    WHERE item NOT IN ('null'::jsonb, '""'::jsonb, '[]'::jsonb, '{}'::jsonb)
  )
`;

// Usage of each of the given fields of the use case, by field id. Fields of
// another use case or organization are left out.
export const getFieldsUsage = async (
  database: Knex,
  organizationId: string,
  useCaseId: string,
  fieldIds: string[]
): Promise<Map<string, FieldUsageCounts>> => {
  if (fieldIds.length === 0) return new Map();
  const result = await database.raw(
    `
      SELECT
        f.id,
        (
          SELECT count(DISTINCT lf.location_id)
          FROM recycler.location_fields lf
          JOIN recycler.locations l ON l.id = lf.location_id
          WHERE lf.field_id = f.id AND l.deleted_at IS NULL AND ${HAS_VALUE}
        ) AS location_count,
        (
          SELECT count(DISTINCT lf.location_id)
          FROM recycler.location_fields lf
          JOIN recycler.locations l ON l.id = lf.location_id
          WHERE lf.field_id = f.id AND l.deleted_at IS NOT NULL AND ${HAS_VALUE}
        ) AS deleted_location_count,
        (
          SELECT count(DISTINCT m.datasource_id)
          FROM recycler.datasource_field_mappings m
          WHERE m.field_id = f.id
        ) AS datasource_count
      FROM recycler.fields f
      JOIN recycler.use_cases uc ON uc.id = f.use_case_id
      WHERE uc.organization_id = ?::uuid
        AND uc.id = ?::uuid
        AND f.id = ANY(?::uuid[]);
    `,
    [organizationId, useCaseId, fieldIds]
  );
  return new Map(
    result.rows.map((row: { id: string }) => [row.id, FieldUsage.parse(row)])
  );
};

export const getFieldUsage = async (
  database: Knex,
  organizationId: string,
  useCaseId: string,
  fieldId: string
): Promise<FieldUsageCounts | null> =>
  (await getFieldsUsage(database, organizationId, useCaseId, [fieldId])).get(fieldId) ?? null;

// Deletes a field with its values and mappings. A field in use is deleted
// only with force, which the caller passes once the user has seen the usage.
export const deleteField = async (
  database: Knex,
  organizationId: string,
  useCaseId: string,
  fieldId: string,
  { force }: { force: boolean }
): Promise<{ status: "deleted" | "not_found" } | { status: "in_use"; usage: FieldUsageCounts }> =>
  database.transaction(async (transaction) => {
    const field = await transaction("recycler.fields as f")
      .join("recycler.use_cases as uc", "uc.id", "f.use_case_id")
      .where("f.id", fieldId)
      .where("uc.id", useCaseId)
      .where("uc.organization_id", organizationId)
      .select("f.id")
      .forUpdate("f")
      .first();
    if (!field) return { status: "not_found" };

    if (!force) {
      const usage = await getFieldUsage(transaction, organizationId, useCaseId, fieldId);
      if (usage && isFieldInUse(usage)) return { status: "in_use", usage };
    }

    // Values and mappings go with it (ON DELETE CASCADE)
    await transaction("recycler.fields").where("id", fieldId).delete();
    return { status: "deleted" };
  });

// Fields of the location type that a save leaves out (not among keptFieldIds)
// and that hold values or mappings, though the save doesn't name them as
// confirmed deletions. A save with any of these must not go through.
export const unconfirmedRemovedFieldsInUse = async (
  database: Knex,
  organizationId: string,
  useCaseId: string,
  {
    locationTypeId,
    keptFieldIds,
    confirmedFieldIds,
  }: { locationTypeId: string; keptFieldIds: string[]; confirmedFieldIds: string[] }
): Promise<string[]> => {
  const confirmed = new Set(confirmedFieldIds);
  const removedFieldIds = (
    await database("recycler.fields")
      .where({ object_id: locationTypeId, use_case_id: useCaseId })
      .whereNotIn("id", keptFieldIds)
      .select("id")
  )
    .map((field) => field.id as string)
    .filter((id) => !confirmed.has(id));
  const usage = await getFieldsUsage(database, organizationId, useCaseId, removedFieldIds);
  return removedFieldIds.filter((id) => {
    const counts = usage.get(id);
    return counts !== undefined && isFieldInUse(counts);
  });
};
