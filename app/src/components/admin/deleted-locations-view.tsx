"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLocale, useMessages } from "@/i18n/locale-provider";
import LocationDetails from "@/components/map/location-details";
import {
  getDeletedLocationDetails,
  getDeletedLocations,
  purgeLocations,
  restoreLocations,
} from "@/services/api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Loader2, RotateCcw, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { Fragment, useState } from "react";
import { toast } from "sonner";

const LocationPointMap = dynamic(
  () => import("@/components/admin/location-point-map"),
  {
    ssr: false,
  }
);

// Opened row of a deleted location: where it was and what it held
const DeletedLocationDetailsPanel = ({
  organizationId,
  useCaseId,
  locationId,
}: {
  organizationId: string;
  useCaseId: string;
  locationId: string;
}) => {
  const messages = useMessages();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["deletedLocation", organizationId, useCaseId, locationId],
    queryFn: () =>
      getDeletedLocationDetails(organizationId, useCaseId, locationId),
  });

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 p-4 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        <p className="text-sm">{messages.adminDeletedLocations.loading}</p>
      </div>
    );
  }
  if (isError || !data) {
    return (
      <p role="alert" className="p-4 text-sm text-destructive">
        {messages.adminDeletedLocations.detailsLoadError}
      </p>
    );
  }

  const fields = Array.isArray(data.properties.fields)
    ? data.properties.fields
    : [];
  return (
    <div className="grid gap-4 p-4 md:grid-cols-2">
      <div className="h-56 overflow-hidden rounded-md border border-gray-200 bg-white">
        {data.lng !== null && data.lat !== null ? (
          <LocationPointMap longitude={data.lng} latitude={data.lat} />
        ) : (
          <p className="p-4 text-sm text-muted-foreground">
            {messages.adminDeletedLocations.noLocation}
          </p>
        )}
      </div>
      <div className="min-w-0 space-y-2">
        {data.datasource_name && (
          <p className="text-sm">
            <span className="text-muted-foreground">
              {messages.adminDeletedLocations.datasource}:
            </span>{" "}
            {data.datasource_name}
          </p>
        )}
        {fields.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {messages.adminDeletedLocations.noFields}
          </p>
        ) : (
          <div className="overflow-hidden rounded-md border border-gray-200 bg-white">
            <LocationDetails
              properties={data.properties}
              latitude={data.lat ?? 0}
              longitude={data.lng ?? 0}
              showHeader={false}
              descriptionOpen
              showGoogleMapsLink={false}
            />
          </div>
        )}
      </div>
    </div>
  );
};

// Deleted locations of a use case, shown on the locations page's Deleted tab
export const DeletedLocationsView = ({
  organizationId,
  useCaseId,
}: {
  organizationId: string;
  useCaseId: string;
}) => {
  const messages = useMessages();
  const { locale } = useLocale();
  const queryClient = useQueryClient();

  const queryKey = ["deletedLocations", organizationId, useCaseId];
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<{
    id: string;
    name: string;
    imported: boolean;
  } | null>(null);
  const {
    data: locations = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey,
    queryFn: () => getDeletedLocations(organizationId, useCaseId),
  });

  const restoreMutation = useMutation({
    mutationFn: (ids: string[]) =>
      restoreLocations(organizationId, useCaseId, ids),
    onSuccess: async (restored) => {
      // Location type counts change with the locations
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({
          queryKey: ["locations", organizationId, useCaseId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["locationTypes", organizationId, useCaseId],
        }),
      ]);
      toast.success(
        restored === 1
          ? messages.adminLocations.locationsRestoredOne
          : messages.adminLocations.locationsRestoredMany.replace(
              "{count}",
              String(restored)
            )
      );
    },
    onError: () => toast.error(messages.adminLocations.restoreFailed),
  });

  const purgeMutation = useMutation({
    mutationFn: (ids: string[]) =>
      purgeLocations(organizationId, useCaseId, ids),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey });
      setPurgeTarget(null);
      toast.success(messages.adminDeletedLocations.purged);
    },
    onError: () => toast.error(messages.adminDeletedLocations.purgeFailed),
  });

  const formatDate = (date: Date) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "short",
      timeStyle: "short",
    }).format(date);
  const sourceLabel = (sourceType: "manual" | "datasource") =>
    sourceType === "manual"
      ? messages.adminLocations.manualSource
      : messages.adminLocations.importedSource;
  const hasImported = locations.some(
    (location) => location.source_type === "datasource"
  );

  return (
    <div className="space-y-3">
      {isLoading ? (
        <div className="flex items-center justify-center gap-2 h-32 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          <p className="text-sm">{messages.adminDeletedLocations.loading}</p>
        </div>
      ) : isError ? (
        <p role="alert" className="text-sm text-destructive">
          {messages.adminDeletedLocations.loadError}
        </p>
      ) : locations.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {messages.adminDeletedLocations.empty}
        </p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {messages.adminDeletedLocations.description}
              {hasImported && ` ${messages.adminDeletedLocations.importedNote}`}
            </p>
            {locations.length > 1 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="locations-outline-button px-3"
                disabled={restoreMutation.isPending}
                onClick={() => {
                  const confirmation =
                    messages.adminDeletedLocations.restoreAllConfirm.replace(
                      "{count}",
                      String(locations.length)
                    );
                  if (window.confirm(confirmation)) {
                    restoreMutation.mutate(
                      locations.map((location) => location.id)
                    );
                  }
                }}
              >
                <RotateCcw className="h-4 w-4 mr-2" />
                {messages.adminDeletedLocations.restoreAll.replace(
                  "{count}",
                  String(locations.length)
                )}
              </Button>
            )}
          </div>
          <div className="rounded-lg border border-gray-200 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                    {messages.adminDeletedLocations.nameColumn}
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                    {messages.adminDeletedLocations.typeColumn}
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                    {messages.adminDeletedLocations.sourceColumn}
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                    {messages.adminDeletedLocations.deletedAtColumn}
                  </th>
                  <th className="w-44"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {locations.map((location) => {
                  const expanded = expandedId === location.id;
                  const detailsId = `deleted-location-details-${location.id}`;
                  return (
                    <Fragment key={location.id}>
                      <tr className="bg-white">
                        <td className="px-2 py-1">
                          <button
                            type="button"
                            aria-expanded={expanded}
                            aria-controls={detailsId}
                            title={messages.adminDeletedLocations.showDetails}
                            onClick={() =>
                              setExpandedId(expanded ? null : location.id)
                            }
                            className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left font-medium break-words hover:bg-gray-50"
                          >
                            <ChevronRight
                              className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-90" : ""}`}
                            />
                            {location.name ||
                              messages.adminDeletedLocations.unnamed}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {location.object_name ??
                            messages.adminLocations.noLocationType}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {sourceLabel(location.source_type)}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground tabular-nums whitespace-nowrap">
                          {formatDate(location.deleted_at)}
                        </td>
                        <td className="px-2 text-right whitespace-nowrap">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="px-3"
                            disabled={restoreMutation.isPending}
                            isLoading={
                              restoreMutation.isPending &&
                              restoreMutation.variables?.length === 1 &&
                              restoreMutation.variables[0] === location.id
                            }
                            onClick={() =>
                              restoreMutation.mutate([location.id])
                            }
                          >
                            <RotateCcw className="h-4 w-4 mr-2" />
                            {messages.adminDeletedLocations.restore}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-9 w-9 text-muted-foreground hover:text-destructive"
                            title={messages.adminDeletedLocations.purge}
                            aria-label={`${messages.adminDeletedLocations.purge}: ${location.name || messages.adminDeletedLocations.unnamed}`}
                            disabled={purgeMutation.isPending}
                            onClick={() =>
                              setPurgeTarget({
                                id: location.id,
                                name:
                                  location.name ||
                                  messages.adminDeletedLocations.unnamed,
                                imported: location.source_type === "datasource",
                              })
                            }
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </td>
                      </tr>
                      {expanded && (
                        <tr id={detailsId} className="bg-gray-50">
                          <td colSpan={5}>
                            <DeletedLocationDetailsPanel
                              organizationId={organizationId}
                              useCaseId={useCaseId}
                              locationId={location.id}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <Dialog
        open={purgeTarget !== null}
        onOpenChange={(open) => {
          if (!open && !purgeMutation.isPending) setPurgeTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {messages.adminDeletedLocations.purgeTitle}
            </DialogTitle>
            <DialogDescription>
              {purgeTarget &&
                messages.adminDeletedLocations.purgeDescription.replace(
                  "{name}",
                  purgeTarget.name
                )}
            </DialogDescription>
          </DialogHeader>
          {purgeTarget?.imported && (
            <p className="text-sm text-muted-foreground">
              {messages.adminDeletedLocations.purgeImportedWarning}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={purgeMutation.isPending}
              onClick={() => setPurgeTarget(null)}
            >
              {messages.adminDeletedLocations.purgeCancel}
            </Button>
            <Button
              type="button"
              variant="destructive"
              isLoading={purgeMutation.isPending}
              disabled={!purgeTarget || purgeMutation.isPending}
              onClick={() => {
                if (purgeTarget) purgeMutation.mutate([purgeTarget.id]);
              }}
            >
              {messages.adminDeletedLocations.purge}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
