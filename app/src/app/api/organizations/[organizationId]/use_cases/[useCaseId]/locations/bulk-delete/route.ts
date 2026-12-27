import { checkOrganizationAuthorization } from "@/lib/authorization";
import db from "@/services/db";
import { LocationIdsRequest, softDeleteLocations } from "@/services/location-deletion";
import { NextRequest, NextResponse } from "next/server";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ organizationId: string; useCaseId: string }> }
) {
  const { organizationId, useCaseId } = await params;

  const authResult = await checkOrganizationAuthorization(
    request,
    organizationId
  );
  if (!authResult.authorized) return authResult.response!;

  const parsed = LocationIdsRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid location ids" }, { status: 400 });
  }

  const ids = await softDeleteLocations(db, organizationId, useCaseId, parsed.data.ids);
  return NextResponse.json({ deleted: ids.length });
}
