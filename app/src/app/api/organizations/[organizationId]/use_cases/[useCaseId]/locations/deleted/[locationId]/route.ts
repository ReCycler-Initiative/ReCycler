import { checkOrganizationAuthorization } from "@/lib/authorization";
import db from "@/services/db";
import { getDeletedLocationDetails } from "@/services/location-deletion";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

export async function GET(
  request: NextRequest,
  {
    params,
  }: {
    params: Promise<{ organizationId: string; useCaseId: string; locationId: string }>;
  }
) {
  const { organizationId, useCaseId, locationId } = await params;

  const authResult = await checkOrganizationAuthorization(
    request,
    organizationId
  );
  if (!authResult.authorized) return authResult.response!;

  if (!z.string().uuid().safeParse(locationId).success) {
    return NextResponse.json({ error: "Location not found" }, { status: 404 });
  }

  const details = await getDeletedLocationDetails(db, organizationId, useCaseId, locationId);
  if (!details) {
    return NextResponse.json({ error: "Location not found" }, { status: 404 });
  }
  return NextResponse.json(details);
}
