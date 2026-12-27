import type { Knex } from "knex";

export const deleteUnusedLocationType = async (
  database: Knex,
  organizationId: string,
  useCaseId: string,
  locationTypeId: string
): Promise<"deleted" | "not_found" | "in_use"> =>
  database.transaction(async (transaction) => {
    const locationType = await transaction("recycler.objects as o")
      .join("recycler.use_cases as uc", "uc.id", "o.use_case_id")
      .where("o.id", locationTypeId)
      .where("uc.id", useCaseId)
      .where("uc.organization_id", organizationId)
      .whereNull("uc.deleted_at")
      .select("o.id")
      .forUpdate("o")
      .first();

    if (!locationType) return "not_found";

    const fields = await transaction("recycler.fields")
      .where("object_id", locationTypeId)
      .select("id")
      .forUpdate();
    const fieldIds = fields.map((field) => field.id);
    // Deleted locations don't count as use
    const references = await Promise.all([
      transaction("recycler.locations")
        .where("object_id", locationTypeId)
        .whereNull("deleted_at")
        .first("id"),
      transaction("recycler.datasources").where("object_id", locationTypeId).first("id"),
      transaction("recycler.location_fields as lf")
        .join("recycler.locations as l", "l.id", "lf.location_id")
        .whereIn("lf.field_id", fieldIds)
        .whereNull("l.deleted_at")
        .first("lf.field_id"),
      transaction("recycler.datasource_field_mappings").whereIn("field_id", fieldIds).first("field_id"),
    ]);

    if (references.some(Boolean)) return "in_use";

    // Deleted locations of this type go for good with it, and so do values
    // of its fields that deleted locations of other types still hold
    await transaction("recycler.locations")
      .where("object_id", locationTypeId)
      .whereNotNull("deleted_at")
      .delete();
    await transaction("recycler.location_fields").whereIn("field_id", fieldIds).delete();
    await transaction("recycler.fields").where("object_id", locationTypeId).delete();
    await transaction("recycler.objects").where("id", locationTypeId).delete();
    return "deleted";
  });