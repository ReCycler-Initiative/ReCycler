import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import knex, { Knex } from "knex";
import config from "../knexfile";
import { deleteField, getFieldUsage, unconfirmedRemovedFieldsInUse } from "../src/services/field-deletion";

const connection = config.connection as { host?: string; port?: number };
assert.ok(["localhost", "127.0.0.1"].includes(connection.host ?? ""), "Tests require a local database");
const database = knex(config);
let useCase: { id: string; organization_id: string };

before(async () => {
  useCase = await database("recycler.use_cases")
    .whereNull("deleted_at")
    .first("id", "organization_id");
  assert.ok(useCase, "Tests require an existing local use case and current migrations");
});

after(async () => { await database.destroy(); });

type Fixture = {
  transaction: Knex.Transaction;
  typeId: string;
  fieldId: string;
  addLocation: (value: unknown, options?: { deleted?: boolean }) => Promise<string>;
};

const withFixture = async (check: (fixture: Fixture) => Promise<void>) => {
  const transaction = await database.transaction();
  const typeId = randomUUID();
  const fieldId = randomUUID();
  try {
    await transaction("recycler.objects").insert({
      id: typeId, use_case_id: useCase.id, name: "Field deletion test type",
    });
    await transaction("recycler.fields").insert({
      id: fieldId, object_id: typeId, use_case_id: useCase.id,
      name: "Field deletion test field", field_type: "text_input",
    });
    const addLocation: Fixture["addLocation"] = async (value, { deleted = false } = {}) => {
      const locationId = randomUUID();
      await transaction("recycler.locations").insert({
        id: locationId, use_case_id: useCase.id, object_id: typeId,
        name: "Field deletion test location",
        deleted_at: deleted ? transaction.fn.now() : null,
      });
      await transaction("recycler.location_fields").insert({
        location_id: locationId, field_id: fieldId, value: JSON.stringify(value),
      });
      return locationId;
    };
    await check({ transaction, typeId, fieldId, addLocation });
  } finally {
    await transaction.rollback();
  }
};

const fieldExists = async (transaction: Knex.Transaction, fieldId: string) =>
  Boolean(await transaction("recycler.fields").where("id", fieldId).first());

test("unused field is deleted without force", async () => {
  await withFixture(async ({ transaction, fieldId }) => {
    const result = await deleteField(transaction, useCase.organization_id, useCase.id, fieldId, { force: false });
    assert.equal(result.status, "deleted");
    assert.equal(await fieldExists(transaction, fieldId), false);
  });
});

test("empty values don't count as use", async () => {
  await withFixture(async ({ transaction, fieldId, addLocation }) => {
    for (const value of [[], [""], "", null, [null, ""], {}]) await addLocation(value);
    const usage = await getFieldUsage(transaction, useCase.organization_id, useCase.id, fieldId);
    assert.deepEqual(usage, { location_count: 0, deleted_location_count: 0, datasource_count: 0 });
    const result = await deleteField(transaction, useCase.organization_id, useCase.id, fieldId, { force: false });
    assert.equal(result.status, "deleted");
  });
});

test("field with values is refused without force and reports its usage", async () => {
  await withFixture(async ({ transaction, fieldId, addLocation }) => {
    await addLocation(["Paper"]);
    await addLocation(["Glass", ""]);
    await addLocation(["Metal"], { deleted: true });
    const datasourceId = randomUUID();
    await transaction("recycler.datasources").insert({
      id: datasourceId, use_case_id: useCase.id,
      name: "Field deletion test source", url: "https://example.invalid/data",
    });
    await transaction("recycler.datasource_field_mappings").insert({
      datasource_id: datasourceId, field_id: fieldId, source_field: "name",
    });

    const result = await deleteField(transaction, useCase.organization_id, useCase.id, fieldId, { force: false });
    assert.deepEqual(result, {
      status: "in_use",
      usage: { location_count: 2, deleted_location_count: 1, datasource_count: 1 },
    });
    assert.equal(await fieldExists(transaction, fieldId), true);
    assert.equal((await transaction("recycler.location_fields").where("field_id", fieldId)).length, 3);
  });
});

test("force deletes a field in use with its values and mappings", async () => {
  await withFixture(async ({ transaction, fieldId, addLocation }) => {
    const locationId = await addLocation(["Paper"]);
    const result = await deleteField(transaction, useCase.organization_id, useCase.id, fieldId, { force: true });
    assert.equal(result.status, "deleted");
    assert.equal(await fieldExists(transaction, fieldId), false);
    assert.equal(await transaction("recycler.location_fields").where("field_id", fieldId).first(), undefined);
    assert.ok(await transaction("recycler.locations").where("id", locationId).first());
  });
});

test("field of another use case is not found", async () => {
  await withFixture(async ({ transaction, fieldId }) => {
    const result = await deleteField(transaction, useCase.organization_id, randomUUID(), fieldId, { force: true });
    assert.equal(result.status, "not_found");
    assert.equal(await getFieldUsage(transaction, randomUUID(), useCase.id, fieldId), null);
    assert.equal(await fieldExists(transaction, fieldId), true);
  });
});

test("saving a location type without a field in use is refused unless the deletion is confirmed", async () => {
  await withFixture(async ({ transaction, typeId, fieldId, addLocation }) => {
    await addLocation(["Paper"]);
    const check = (keptFieldIds: string[], confirmedFieldIds: string[]) =>
      unconfirmedRemovedFieldsInUse(transaction, useCase.organization_id, useCase.id, {
        locationTypeId: typeId, keptFieldIds, confirmedFieldIds,
      });
    assert.deepEqual(await check([], []), [fieldId]);
    assert.deepEqual(await check([], [fieldId]), []);
    assert.deepEqual(await check([fieldId], []), []);
  });
});

test("saving a location type without an unused field needs no confirmation", async () => {
  await withFixture(async ({ transaction, typeId, addLocation }) => {
    await addLocation([""]);
    const result = await unconfirmedRemovedFieldsInUse(transaction, useCase.organization_id, useCase.id, {
      locationTypeId: typeId, keptFieldIds: [], confirmedFieldIds: [],
    });
    assert.deepEqual(result, []);
  });
});
