import { checkOrganizationAuthorization } from "@/lib/authorization";
import db from "@/services/db";
import { getFieldUsage } from "@/services/field-deletion";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const Params = z.object({
  organizationId: z.string().uuid(),
  useCaseId: z.string().uuid(),
  fieldId: z.string().uuid(),
});

// What deleting the field would remove, for the delete confirmation
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<z.infer<typeof Params>> }
) {
  const parsed = Params.safeParse(await params);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid identifiers" }, { status: 400 });
  }
  const { organizationId, useCaseId, fieldId } = parsed.data;

  const authResult = await checkOrganizationAuthorization(request, organizationId);
  if (!authResult.authorized) return authResult.response!;

  const usage = await getFieldUsage(db, organizationId, useCaseId, fieldId);
  if (!usage) {
    return NextResponse.json({ error: "Field not found" }, { status: 404 });
  }
  return NextResponse.json(usage);
}
