import db from "@/services/db";
import { NextRequest, NextResponse } from "next/server";
import { checkOrganizationAuthorization } from "@/lib/authorization";
import { z } from "zod";

export async function GET(
  request: NextRequest,
  {
    params,
  }: {
    params: Promise<{
      organizationId: string;
      useCaseId: string;
      locationId: string;
    }>;
  }
) {
  const { organizationId, useCaseId, locationId } = await params;

  const authResult = await checkOrganizationAuthorization(
    request,
    organizationId
  );

  if (!authResult.authorized) {
    return authResult.response!;
  }

  const rows = (
    await db.raw(
      `
        SELECT
          l.id,
          l.name,
          ds.name AS datasource_name,
          lt.id AS object_id,
          lt.name AS object_name,
          CASE
            WHEN l.datasource_id IS NULL THEN 'manual'
            ELSE 'datasource'
          END AS source_type,
          ST_AsGeoJSON(l.geom)::jsonb as geom,
          ST_AsGeoJSON(l.source_geom)::jsonb as source_geom,
          f.id         AS field_id,
          f.name       AS field_name,
          f.field_type,
          f.options,
          f.required,
          f.order      AS field_order,
          lf.value     AS field_value
        FROM recycler.locations l
        INNER JOIN recycler.use_cases uc ON l.use_case_id = uc.id
        LEFT JOIN recycler.datasources ds ON l.datasource_id = ds.id
        LEFT JOIN recycler.objects lt ON lt.id = l.object_id
        LEFT JOIN recycler.fields f ON f.use_case_id = uc.id
        LEFT JOIN recycler.location_fields lf
          ON lf.location_id = l.id AND lf.field_id = f.id
        WHERE uc.organization_id = ?::uuid
          AND uc.id = ?::uuid
          AND l.id = ?::uuid
          AND l.deleted_at IS NULL
        ORDER BY f.order;
      `,
      [organizationId, useCaseId, locationId]
    )
  ).rows;

  if (!rows.length) {
    return NextResponse.json({ error: "Location not found" }, { status: 404 });
  }

  const first = rows[0];
  const fields = rows
    .filter((r: any) => r.field_id)
    .map((r: any) => ({
      id: r.field_id,
      name: r.field_name,
      field_type: r.field_type,
      options: r.options,
      required: r.required ?? false,
      order: r.field_order,
      value: r.field_value ?? [],
    }));

  return NextResponse.json({
    type: "Feature" as const,
    geometry: first.geom,
    properties: {
      datasource_name: first.datasource_name ?? undefined,
      id: first.id,
      name: first.name,
      object_id: first.object_id ?? undefined,
      object_name: first.object_name ?? undefined,
      fields,
      source_type: first.source_type ?? undefined,
      source_geometry: first.source_geom ?? undefined,
    },
  });
}

const GeoJsonGeometry = z.object({
  type: z.string(),
  coordinates: z.unknown(),
});

const UpdateLocationBody = z.object({
  name: z.string().trim().min(1),
  longitude: z.number().finite(),
  latitude: z.number().finite(),
  object_id: z.string().uuid().optional(),
  source_geometry: GeoJsonGeometry.nullable().optional(),
  fieldValues: z
    .array(
      z.object({
        fieldId: z.string().uuid(),
        values: z.array(z.string()),
      })
    )
    .optional(),
});

export async function PUT(
  request: NextRequest,
  {
    params,
  }: {
    params: Promise<{
      organizationId: string;
      useCaseId: string;
      locationId: string;
    }>;
  }
) {
  const { organizationId, useCaseId, locationId } = await params;

  const authResult = await checkOrganizationAuthorization(
    request,
    organizationId
  );

  if (!authResult.authorized) {
    return authResult.response!;
  }

  const json = await request.json().catch(() => null);
  const parsed = UpdateLocationBody.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const {
    name,
    longitude,
    latitude,
    object_id,
    source_geometry,
    fieldValues,
  } = parsed.data;

  if (object_id) {
    const object = await db("recycler.objects")
      .select("id")
      .where({ id: object_id, use_case_id: useCaseId })
      .first();
    if (!object) {
      return NextResponse.json({ error: "Location type not found" }, { status: 400 });
    }
  }

  const hasSourceGeometryField =
    json !== null && typeof json === "object" && "source_geometry" in json;

  const updated = await db.raw(
    hasSourceGeometryField && source_geometry
      ? `
          UPDATE recycler.locations l
          SET
            name = ?,
            geom = ST_SetSRID(ST_Point(?, ?), 4326),
            source_geom = ST_SetSRID(ST_GeomFromGeoJSON(?), 4326)
          FROM recycler.use_cases uc
          WHERE l.use_case_id = uc.id
            AND uc.organization_id = ?::uuid
            AND uc.id = ?::uuid
            AND l.id = ?::uuid
            AND l.deleted_at IS NULL
          RETURNING l.id;
        `
      : hasSourceGeometryField
        ? `
            UPDATE recycler.locations l
            SET
              name = ?,
              geom = ST_SetSRID(ST_Point(?, ?), 4326),
              source_geom = NULL
            FROM recycler.use_cases uc
            WHERE l.use_case_id = uc.id
              AND uc.organization_id = ?::uuid
              AND uc.id = ?::uuid
              AND l.id = ?::uuid
              AND l.deleted_at IS NULL
            RETURNING l.id;
          `
        : `
            UPDATE recycler.locations l
            SET
              name = ?,
              geom = ST_SetSRID(ST_Point(?, ?), 4326)
            FROM recycler.use_cases uc
            WHERE l.use_case_id = uc.id
              AND uc.organization_id = ?::uuid
              AND uc.id = ?::uuid
              AND l.id = ?::uuid
              AND l.deleted_at IS NULL
            RETURNING l.id;
          `,
    hasSourceGeometryField && source_geometry
      ? [
          name,
          longitude,
          latitude,
          JSON.stringify(source_geometry),
          organizationId,
          useCaseId,
          locationId,
        ]
      : [
          name,
          longitude,
          latitude,
          organizationId,
          useCaseId,
          locationId,
        ]
  );

  if (!updated.rows?.[0]) {
    return NextResponse.json({ error: "Location not found" }, { status: 404 });
  }

  if (object_id) {
    await db("recycler.locations")
      .where({ id: locationId })
      .update({ object_id });

    // Values of fields that don't belong to the location's type are dropped
    await db.raw(
      `
        DELETE FROM recycler.location_fields lf
        USING recycler.fields f
        WHERE lf.field_id = f.id
          AND lf.location_id = ?::uuid
          AND f.object_id IS DISTINCT FROM ?::uuid
      `,
      [locationId, object_id]
    );
  }

  if (fieldValues && fieldValues.length > 0) {
    await db.raw(
      `DELETE FROM recycler.location_fields WHERE location_id = ?::uuid`,
      [locationId]
    );

    await db("recycler.location_fields").insert(
      fieldValues.map(({ fieldId, values }) => ({
        id: db.raw("uuid_generate_v4()"),
        location_id: locationId,
        field_id: fieldId,
        value: JSON.stringify(values),
      }))
    );
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  request: NextRequest,
  {
    params,
  }: {
    params: Promise<{
      organizationId: string;
      useCaseId: string;
      locationId: string;
    }>;
  }
) {
  const { organizationId, useCaseId, locationId } = await params;

  const authResult = await checkOrganizationAuthorization(
    request,
    organizationId
  );

  if (!authResult.authorized) {
    return authResult.response!;
  }

  const deleted = await db.raw(
    `
      UPDATE recycler.locations l
      SET deleted_at = now()
      FROM recycler.use_cases uc
      WHERE l.use_case_id = uc.id
        AND uc.organization_id = ?::uuid
        AND uc.id = ?::uuid
        AND l.id = ?::uuid
        AND l.deleted_at IS NULL
      RETURNING l.id;
    `,
    [organizationId, useCaseId, locationId]
  );

  if (!deleted.rows?.[0]) {
    return NextResponse.json({ error: "Location not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
