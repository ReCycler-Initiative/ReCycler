"use client";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMessages } from "@/i18n/locale-provider";
import Link from "next/link";

// Switches the locations page between its locations and its deleted
// locations (?view=deleted)
export const LocationsTabs = ({
  organizationId,
  useCaseId,
  active,
  className,
}: {
  organizationId: string;
  useCaseId: string;
  active: "locations" | "deleted";
  className?: string;
}) => {
  const messages = useMessages();
  const basePath = `/admin/organizations/${organizationId}/use_cases/${useCaseId}/locations`;

  return (
    <Tabs value={active} className={className}>
      <TabsList>
        <TabsTrigger value="locations" asChild>
          <Link href={basePath}>{messages.adminLocations.title}</Link>
        </TabsTrigger>
        <TabsTrigger value="deleted" asChild>
          <Link href={`${basePath}?view=deleted`}>
            {messages.adminLocations.deletedLocations}
          </Link>
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
};
