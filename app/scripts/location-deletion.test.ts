import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import knex, { Knex } from "knex";
import config from "../knexfile";
import {
  getDeletedLocationDetails,
  listDeletedLocations,
  purgeLocations,
  restoreLocations,
  softDeleteLocations,
} from "../src/services/location-deletion";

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

const withLocations = async (check: (transaction: Knex.Transaction, ids: string[]) => Promise<void>) => {
  const transaction = await database.transaction();
  const ids = [randomUUID(), randomUUID()];
  try {
    await transaction("recycler.locations").insert(ids.map((id) => ({
      id, use_case_id: useCase.id, name: "Bulk deletion test location",
    })));
    await check(transaction, ids);
  } finally {
    await transaction.rollback();
  }
};

const deletedAt = async (transaction: Knex.Transaction, id: string) =>
  (await transaction("recycler.locations").where({ id }).first("deleted_at"))?.deleted_at;

test("locations are soft deleted and restored", async () => {
  await withLocations(async (transaction, ids) => {
    const deleted = await softDeleteLocations(transaction, useCase.organization_id, useCase.id, ids);
    assert.deepEqual([...deleted].sort(), [...ids].sort());
    for (const id of ids) assert.ok(await deletedAt(transaction, id));

    const restored = await restoreLocations(transaction, useCase.organization_id, useCase.id, ids);
    assert.deepEqual([...restored].sort(), [...ids].sort());
    for (const id of ids) assert.equal(await deletedAt(transaction, id), null);
  });
});

test("only locations in the wanted state change", async () => {
  await withLocations(async (transaction, [first, second]) => {
    await softDeleteLocations(transaction, useCase.organization_id, useCase.id, [first]);
    assert.deepEqual(
      await softDeleteLocations(transaction, useCase.organization_id, useCase.id, [first, second]),
      [second]
    );
    await restoreLocations(transaction, useCase.organization_id, useCase.id, [first]);
    assert.deepEqual(await restoreLocations(transaction, useCase.organization_id, useCase.id, [first]), []);
  });
});

test("wrong organization or use case changes nothing", async () => {
  await withLocations(async (transaction, ids) => {
    assert.deepEqual(await softDeleteLocations(transaction, randomUUID(), useCase.id, ids), []);
    assert.deepEqual(await softDeleteLocations(transaction, useCase.organization_id, randomUUID(), ids), []);
    for (const id of ids) assert.equal(await deletedAt(transaction, id), null);

    await softDeleteLocations(transaction, useCase.organization_id, useCase.id, ids);
    assert.deepEqual(await restoreLocations(transaction, randomUUID(), useCase.id, ids), []);
    assert.deepEqual(await restoreLocations(transaction, useCase.organization_id, randomUUID(), ids), []);
    for (const id of ids) assert.ok(await deletedAt(transaction, id));
  });
});

test("only deleted locations of the use case are listed", async () => {
  await withLocations(async (transaction, [first, second]) => {
    await softDeleteLocations(transaction, useCase.organization_id, useCase.id, [first]);
    const listed = await listDeletedLocations(transaction, useCase.organization_id, useCase.id);
    const ids = listed.map((location) => location.id);
    assert.ok(ids.includes(first));
    assert.ok(!ids.includes(second));
    const location = listed.find((item) => item.id === first);
    assert.equal(location?.source_type, "manual");
    assert.ok(location?.deleted_at instanceof Date);
    assert.deepEqual(await listDeletedLocations(transaction, randomUUID(), useCase.id), []);
  });
});

test("details are given only for a deleted location of the use case", async () => {
  await withLocations(async (transaction, [first, second]) => {
    await transaction("recycler.locations").where({ id: first })
      .update({ geom: transaction.raw("ST_SetSRID(ST_MakePoint(24.94, 60.17), 4326)") });
    await softDeleteLocations(transaction, useCase.organization_id, useCase.id, [first]);

    const details = await getDeletedLocationDetails(transaction, useCase.organization_id, useCase.id, first);
    assert.equal(details?.id, first);
    assert.equal(details?.lng, 24.94);
    assert.equal(details?.lat, 60.17);
    assert.equal(details?.properties.name, "Bulk deletion test location");
    assert.deepEqual(details?.properties.fields, []);

    assert.equal(await getDeletedLocationDetails(transaction, useCase.organization_id, useCase.id, second), null);
    assert.equal(await getDeletedLocationDetails(transaction, randomUUID(), useCase.id, first), null);
  });
});

test("only deleted locations of the use case are purged", async () => {
  await withLocations(async (transaction, [first, second]) => {
    await softDeleteLocations(transaction, useCase.organization_id, useCase.id, [first]);
    assert.deepEqual(await purgeLocations(transaction, randomUUID(), useCase.id, [first]), []);
    assert.deepEqual(
      await purgeLocations(transaction, useCase.organization_id, useCase.id, [first, second]),
      [first]
    );
    assert.equal(await transaction("recycler.locations").where({ id: first }).first(), undefined);
    assert.ok(await transaction("recycler.locations").where({ id: second }).first());
  });
});
