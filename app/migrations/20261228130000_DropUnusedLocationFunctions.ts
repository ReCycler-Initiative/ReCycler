import type { Knex } from "knex";

// The app queries locations directly and never calls these functions. They
// don't know about soft-deleted locations, so they are dropped rather than
// left to return deleted ones.
export async function up(knex: Knex): Promise<void> {
  await knex.raw(`DROP FUNCTION IF EXISTS recycler.get_locations(UUID)`);
  await knex.raw(
    `DROP FUNCTION IF EXISTS recycler.get_location_fields(UUID, UUID)`
  );
}

// Restores the functions as 20260505000000_RefactorFieldsSchema created them
export async function down(knex: Knex): Promise<void> {
  await knex.raw(`
    CREATE FUNCTION recycler.get_locations(use_case_uuid UUID)
    RETURNS TABLE (
      location_id    UUID,
      location_name  TEXT,
      location_geom  JSONB,
      field_id       UUID,
      field_name     TEXT,
      field_type     TEXT,
      field_values   JSONB,
      field_order    INT
    ) AS $$
    BEGIN
      RETURN QUERY
      SELECT
        l.id                          AS location_id,
        l.name::TEXT                  AS location_name,
        ST_AsGeoJSON(l.geom)::jsonb   AS location_geom,
        f.id                          AS field_id,
        f.name::TEXT                  AS field_name,
        f.field_type::TEXT            AS field_type,
        lf.value                      AS field_values,
        f.order                       AS field_order
      FROM recycler.locations l
      LEFT JOIN recycler.location_fields lf ON l.id = lf.location_id
      LEFT JOIN recycler.fields f ON lf.field_id = f.id
      WHERE l.use_case_id = use_case_uuid
      ORDER BY l.name, f.order;
    END;
    $$ LANGUAGE plpgsql;
  `);

  await knex.raw(`
    CREATE FUNCTION recycler.get_location_fields(use_case_uuid UUID, location_uuid UUID)
    RETURNS TABLE (
      location_id   UUID,
      field_id      UUID,
      field_name    TEXT,
      field_type    TEXT,
      field_values  JSONB,
      field_order   INT
    ) AS $$
    BEGIN
      RETURN QUERY
      SELECT
        l.id            AS location_id,
        f.id            AS field_id,
        f.name::TEXT    AS field_name,
        f.field_type::TEXT AS field_type,
        lf.value        AS field_values,
        f.order         AS field_order
      FROM recycler.locations l
      LEFT JOIN recycler.location_fields lf ON l.id = lf.location_id
      LEFT JOIN recycler.fields f ON lf.field_id = f.id
      WHERE l.use_case_id = use_case_uuid AND l.id = location_uuid
      ORDER BY f.order;
    END;
    $$ LANGUAGE plpgsql;
  `);
}
