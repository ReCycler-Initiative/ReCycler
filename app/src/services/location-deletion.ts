import type { Knex } from "knex";
import { z } from "zod";

// Most locations one bulk delete or restore may touch
export const MAX_BULK_LOCATIONS = 5000;

export const LocationIdsRequest = z.object({
  ids: z.array(z.string().uuid()).min(1).max(MAX_BULK_LOCATIONS),
});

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
