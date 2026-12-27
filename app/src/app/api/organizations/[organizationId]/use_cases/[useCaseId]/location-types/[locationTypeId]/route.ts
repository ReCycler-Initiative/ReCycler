import { checkOrganizationAuthorization } from "@/lib/authorization";
import db from "@/services/db";
import { unconfirmedRemovedFieldsInUse } from "@/services/field-deletion";
import { deleteUnusedLocationType } from "@/services/location-type-deletion";
import { LocationType, LocationTypeRecord } from "@/types";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{
    organizationId: string;
    useCaseId: string;
    locationTypeId: string;
  }> }
) {
  const parsed = z.object({
    organizationId: z.string().uuid(),
    useCaseId: z.string().uuid(),
    locationTypeId: z.string().uuid(),
  }).safeParse(await params);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid identifiers" }, { status: 400 });
  }

  const { organizationId, useCaseId, locationTypeId } = parsed.data;
  const authResult = await checkOrganizationAuthorization(request, organizationId);
  if (!authResult.authorized) return authResult.response!;

  const result = await deleteUnusedLocationType(db, organizationId, useCaseId, locationTypeId);
  if (result === "not_found") {
    return NextResponse.json({ error: "Object not found" }, { status: 404 });
  }
  if (result === "in_use") {
    return NextResponse.json({ error: "Object type is in use", code: "LOCATION_TYPE_IN_USE" }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}

export async function GET(
  request: NextRequest,
  {
    params,
  }: {
    params: Promise<{
      organizationId: string;
      useCaseId: string;
      locationTypeId: string;
    }>;
  }
) {
  const { organizationId, useCaseId, locationTypeId } = await params;

  const authResult = await checkOrganizationAuthorization(
    request,
    organizationId
  );
  if (!authResult.authorized) return authResult.response!;

  const result = await db.raw(
    `
    SELECT 
      o.*,
      COALESCE(
        json_agg(
          f.* ORDER BY f.order NULLS LAST, f.created_at
        ) FILTER (WHERE f.id IS NOT NULL),
        '[]'
      ) as fields
    FROM recycler.objects o
    INNER JOIN recycler.use_cases uc ON o.use_case_id = uc.id
    LEFT JOIN recycler.fields f ON f.object_id = o.id
    WHERE uc.organization_id = ?::uuid 
      AND uc.id = ?::uuid 
      AND o.id = ?::uuid
    GROUP BY o.id
    `,
    [organizationId, useCaseId, locationTypeId]
  );

  if (result.rows.length === 0) {
    return NextResponse.json({ error: "Object not found" }, { status: 404 });
  }

  return NextResponse.json(LocationTypeRecord.parse(result.rows[0]));
}

export async function PUT(
  request: NextRequest,
  {
    params,
  }: {
    params: Promise<{
      organizationId: string;
      useCaseId: string;
      locationTypeId: string;
    }>;
  }
) {
  const { organizationId, useCaseId, locationTypeId } = await params;

  const authResult = await checkOrganizationAuthorization(
    request,
    organizationId
  );
  if (!authResult.authorized) return authResult.response!;

  const body = await request.json();
  const data = LocationTypeRecord.parse(body);
  // Saved fields the user removed in the form, having seen in the delete
  // dialog what goes with them
  const confirmedFieldIds = z.array(z.string().uuid()).default([]).parse(body?.deleted_field_ids);

  // Fields left out of the body are deleted. One that holds values or
  // mappings is deleted only when the body names it in deleted_field_ids,
  // so a client that just leaves a field out can't lose its values.
  const keptFieldIds = data.fields.flatMap((f) => ("id" in f && f.id ? [f.id] : []));
  const fieldsInUse = await unconfirmedRemovedFieldsInUse(db, organizationId, useCaseId, {
    locationTypeId,
    keptFieldIds,
    confirmedFieldIds,
  });
  if (fieldsInUse.length > 0) {
    return NextResponse.json(
      { error: "Fields are in use", code: "FIELD_IN_USE", field_ids: fieldsInUse },
      { status: 409 }
    );
  }

  // Update object
  const result = await db.raw(
    `
    UPDATE recycler.objects o
    SET name = ?::text
    FROM recycler.use_cases uc
    WHERE o.id = ?::uuid 
      AND o.use_case_id = uc.id
      AND uc.id = ?::uuid 
      AND uc.organization_id = ?::uuid
    RETURNING o.*
    `,
    [data.name, locationTypeId, useCaseId, organizationId]
  );

  if (result.rows.length === 0) {
    return NextResponse.json({ error: "Object not found" }, { status: 404 });
  }

  const updatedObject = result.rows[0];

  // Get existing fields
  const existingFields = await db("recycler.fields")
    .where({ object_id: locationTypeId })
    .select("id");

  const existingFieldIds = new Set(existingFields.map((f) => f.id));
  const incomingFieldIds = new Set(
    data.fields
      .filter((f) => "id" in f && f.id)
      .map((f) => ("id" in f ? f.id : ""))
  );

  // Delete removed fields
  const fieldsToDelete = [...existingFieldIds].filter(
    (id) => !incomingFieldIds.has(id)
  );
  if (fieldsToDelete.length > 0) {
    await db("recycler.fields").whereIn("id", fieldsToDelete).delete();
  }

  // Update or insert fields
  const fields = await Promise.all(
    data.fields.map(async (field, index) => {
      if ("id" in field && field.id) {
        // Update existing field
        const [row] = await db("recycler.fields")
          .where({ id: field.id })
          .update({
            name: field.name,
            field_type: field.field_type,
            required: field.required ?? false,
            options: field.options ? JSON.stringify(field.options) : null,
            order: index,
          })
          .returning("*");

        return row;
      } else {
        // Insert new field
        const [row] = await db("recycler.fields")
          .insert({
            id: db.raw("uuid_generate_v4()"),
            object_id: locationTypeId,
            use_case_id: useCaseId,
            name: field.name,
            field_type: field.field_type,
            required: field.required ?? false,
            options: field.options ? JSON.stringify(field.options) : null,
            order: index,
            created_at: db.fn.now(),
          })
          .returning("*");

        return row;
      }
    })
  );

  return NextResponse.json(
    LocationTypeRecord.parse({ ...updatedObject, fields, use_case_id: useCaseId })
  );
}

export async function POST(
  request: NextRequest,
  {
    params,
  }: {
    params: Promise<{
      organizationId: string;
      useCaseId: string;
    }>;
  }
) {
  const { organizationId, useCaseId } = await params;

  const authResult = await checkOrganizationAuthorization(
    request,
    organizationId
  );
  if (!authResult.authorized) return authResult.response!;

  const body = await request.json();
  const data = LocationType.parse(body);

  const result = await db.raw(
    `
    INSERT INTO recycler.objects (use_case_id, name)
    SELECT uc.id, ?::text
    FROM recycler.use_cases uc
    WHERE uc.id = ?::uuid 
      AND uc.organization_id = ?::uuid
    RETURNING *, '[]'::json as fields
    `,
    [data.name, useCaseId, organizationId]
  );

  if (result.rows.length === 0) {
    return NextResponse.json({ error: "Use case not found" }, { status: 404 });
  }

  return NextResponse.json(LocationTypeRecord.parse(result.rows[0]), { status: 201 });
}
