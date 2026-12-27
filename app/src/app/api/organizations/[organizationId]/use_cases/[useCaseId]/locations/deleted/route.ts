import { checkOrganizationAuthorization } from "@/lib/authorization";
import db from "@/services/db";
import { listDeletedLocations } from "@/services/location-deletion";
import { NextRequest, NextResponse } from "next/server";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ organizationId: string; useCaseId: string }> }
) {
  const { organizationId, useCaseId } = await params;

  const authResult = await checkOrganizationAuthorization(
    request,
    organizationId
  );
  if (!authResult.authorized) return authResult.response!;

  return NextResponse.json(
    await listDeletedLocations(db, organizationId, useCaseId)
  );
}
