import type { Knex } from "knex";

// Deleted locations keep their row (deleted_at is set) so that a delete can
// be undone and a data source import doesn't bring them back.
export async function up(knex: Knex): Promise<void> {
  await knex.schema
    .withSchema("recycler")
    .table("locations", (table) => {
      table.timestamp("deleted_at").nullable();
    });
  await knex.raw(`
    CREATE INDEX locations_use_case_active_idx
    ON recycler.locations (use_case_id)
    WHERE deleted_at IS NULL
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`DELETE FROM recycler.locations WHERE deleted_at IS NOT NULL`);
  await knex.raw(`DROP INDEX IF EXISTS recycler.locations_use_case_active_idx`);
  await knex.schema
    .withSchema("recycler")
    .table("locations", (table) => {
      table.dropColumn("deleted_at");
    });
}
