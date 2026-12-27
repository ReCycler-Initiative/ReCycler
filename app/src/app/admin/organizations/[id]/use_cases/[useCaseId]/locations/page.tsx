"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams, useSearchParams } from "next/navigation";
import { AdminList } from "@/components/admin/admin-list";
import {
  AdminMapView,
  LocationMarker,
} from "@/components/admin/admin-map-view";
import { SplitMapLayout } from "@/components/admin/split-map-layout";
import { PageTemplate } from "@/components/admin/page-template";
import { PageGuide } from "@/components/admin/page-guide";
import { PageIntro } from "@/components/admin/page-intro";
import { LocationEditPanel } from "@/components/admin/location-edit-panel";
import { LocationsTabs } from "@/components/admin/locations-tabs";
import { DeletedLocationsView } from "@/components/admin/deleted-locations-view";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LocationTypeChips } from "@/components/location-type-chips";
import { FieldMaterials, FieldSelections } from "@/components/field-materials";
import { MoreHorizontal, Plus, SlidersHorizontal, Trash2, X } from "lucide-react";
import { useLocale, useMessages } from "@/i18n/locale-provider";
import { filterAdminLocations, LocationSourceFilter } from "@/lib/location-filters";
import { localizeMaterialNameCandidate } from "@/lib/material-translations";
import {
  deleteLocation,
  deleteLocations,
  getLocations,
  getLocationTypes,
  getUseCaseById,
  getFields,
  restoreLocations,
} from "@/services/api";
import { toast } from "sonner";

const ITEMS_PER_PAGE = 15;

const LocationsPage = () => {
  const messages = useMessages();
  const { locale } = useLocale();
  const params = useParams<{ id: string; useCaseId: string }>();
  const organizationId = params.id;
  // Set when returning from another admin page, e.g. the location type editor
  const searchParams = useSearchParams();
  const initialLocationId = searchParams.get("location");
  // Set when coming from the location types list: show only this type
  const initialTypeId = searchParams.get("type");
  const showDeleted = searchParams.get("view") === "deleted";
  const [selectedId, setSelectedId] = useState<string | null>(initialLocationId);
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState("");
  const [hiddenTypeIds, setHiddenTypeIds] = useState<string[]>([]);
  const [fieldFilters, setFieldFilters] = useState<FieldSelections>({});
  const [sourceType, setSourceType] = useState<LocationSourceFilter>("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  const [addMode, setAddMode] = useState(false);
  const [addDraft, setAddDraft] = useState<{
    longitude: number;
    latitude: number;
  } | null>(null);
  const [locationTypeMode, setLocationTypeMode] = useState<"point" | "polygon">("point");
  const [polygonNodes, setPolygonNodes] = useState<[number, number][]>([]);
  const [polygonParts, setPolygonParts] = useState<[number, number][][]>([]);

  const [editId, setEditId] = useState<string | null>(initialLocationId);
  const [relocateMode, setRelocateMode] = useState(false);
  const [pickedLngLat, setPickedLngLat] = useState<{
    longitude: number;
    latitude: number;
  } | null>(null);
  const [editLocationTypeMode, setEditLocationTypeMode] = useState<"point" | "polygon">("point");
  const [editPolygonNodes, setEditPolygonNodes] = useState<[number, number][]>([]);
  const [editPolygonParts, setEditPolygonParts] = useState<[number, number][][]>([]);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  // Ids of the shown locations, taken when the bulk delete dialog opens
  const [bulkDeleteIds, setBulkDeleteIds] = useState<string[] | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<
    { id: string; name: string } | null
  >(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["locations", organizationId, params.useCaseId],
    queryFn: () => getLocations(organizationId, params.useCaseId),
  });

  const useCaseQuery = useQuery({
    queryKey: ["use_case", organizationId, params.useCaseId],
    queryFn: () => getUseCaseById(organizationId, params.useCaseId),
  });

  const locationTypesQuery = useQuery({
    queryKey: ["locationTypes", organizationId, params.useCaseId],
    queryFn: () => getLocationTypes(organizationId, params.useCaseId),
  });
  const locationTypes = locationTypesQuery.data ?? [];
  const [appliedInitialTypeId, setAppliedInitialTypeId] = useState<string | null>(null);
  useEffect(() => {
    if (!initialTypeId || appliedInitialTypeId === initialTypeId) return;
    const types = locationTypesQuery.data;
    if (!types) return;
    setAppliedInitialTypeId(initialTypeId);
    if (!types.some((type) => type.id === initialTypeId)) return;
    setHiddenTypeIds(types.filter((type) => type.id !== initialTypeId).map((type) => type.id));
    setCurrentPage(1);
  }, [initialTypeId, appliedInitialTypeId, locationTypesQuery.data]);
  const fieldsQuery = useQuery({
    queryKey: ["fields", organizationId, params.useCaseId],
    queryFn: () => getFields(organizationId, params.useCaseId),
    staleTime: Infinity,
  });
  const fieldChoices = useMemo(() => Object.fromEntries(
    (fieldsQuery.data ?? [])
      .filter((field) => field.field_type === "multi_select")
      .map((field) => [field.id, field.options?.choices ?? []])
  ), [fieldsQuery.data]);
  const fieldTypeIds = useMemo(() => Object.fromEntries(
    (fieldsQuery.data ?? []).map((field) => [field.id, field.object_id ?? null])
  ), [fieldsQuery.data]);
  // With several types shown, a filter's label tells which type it is for
  const visibleTypes = locationTypes.filter((type) => !hiddenTypeIds.includes(type.id));
  const typeNames = new Map(locationTypes.map((type) => [type.id, type.name]));
  const activeFieldChoices = (fieldsQuery.data ?? []).flatMap((field) =>
    (fieldFilters[field.id] ?? []).flatMap((index) => {
      const choice = field.options?.choices?.[index];
      if (choice === undefined) return [];
      const typeName = visibleTypes.length > 1 && field.object_id
        ? typeNames.get(field.object_id)
        : undefined;
      const fieldLabel = `${field.name}: ${localizeMaterialNameCandidate(choice, locale)}`;
      return [{
        fieldId: field.id,
        index,
        label: typeName ? `${typeName} · ${fieldLabel}` : fieldLabel,
      }];
    })
  );
  // Filters set in the filters dialog; search and types show on their own
  const dialogFilterCount = activeFieldChoices.length + (sourceType === "all" ? 0 : 1);
  const activeFilterCount = dialogFilterCount + hiddenTypeIds.length +
    (searchQuery.trim() ? 1 : 0);
  const sourceLabels = {
    all: messages.adminLocations.allSources,
    manual: messages.adminLocations.manualSource,
    datasource: messages.adminLocations.importedSource,
  };
  const clearFilters = () => {
    setSearchQuery("");
    setHiddenTypeIds([]);
    setFieldFilters({});
    setSourceType("all");
  };

  // Location type counts change with the locations
  const refreshLocations = () => Promise.all([
    queryClient.invalidateQueries({
      queryKey: ["locations", organizationId, params.useCaseId],
    }),
    queryClient.invalidateQueries({
      queryKey: ["locationTypes", organizationId, params.useCaseId],
    }),
    queryClient.invalidateQueries({
      queryKey: ["deletedLocations", organizationId, params.useCaseId],
    }),
  ]);

  const countMessage = (count: number, one: string, many: string) =>
    count === 1 ? one : many.replace("{count}", String(count));

  const restoreMutation = useMutation({
    mutationFn: (ids: string[]) =>
      restoreLocations(organizationId, params.useCaseId, ids),
    onSuccess: async (restored) => {
      await refreshLocations();
      toast.success(countMessage(
        restored,
        messages.adminLocations.locationsRestoredOne,
        messages.adminLocations.locationsRestoredMany
      ));
    },
    onError: () => toast.error(messages.adminLocations.restoreFailed),
  });

  const toastWithUndo = (message: string, ids: string[]) =>
    toast.success(message, {
      duration: 10000,
      action: {
        label: messages.adminLocations.undo,
        onClick: () => restoreMutation.mutate(ids),
      },
    });

  const deleteMutation = useMutation({
    mutationFn: (locationId: string) =>
      deleteLocation(organizationId, params.useCaseId, locationId),
    onSuccess: async (_, locationId) => {
      await refreshLocations();
      setDeleteDialogOpen(false);
      setDeleteTarget(null);
      setEditId(null);
      if (selectedId === locationId) setSelectedId(null);
      toastWithUndo(messages.adminLocationPanel.locationDeleted, [locationId]);
    },
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) =>
      deleteLocations(organizationId, params.useCaseId, ids),
    onSuccess: async (deleted, ids) => {
      await refreshLocations();
      setBulkDeleteIds(null);
      if (editId && ids.includes(editId)) setEditId(null);
      if (selectedId && ids.includes(selectedId)) setSelectedId(null);
      toastWithUndo(countMessage(
        deleted,
        messages.adminLocations.locationsDeletedOne,
        messages.adminLocations.locationsDeletedMany
      ), ids);
    },
    onError: () => toast.error(messages.adminLocations.deleteFailed),
  });

  // Transform GeoJSON data to LocationMarker format
  const locations: (LocationMarker & {
    title: string;
    typeId?: string;
    typeName?: string;
  })[] = useMemo(
    () =>
      data?.features
        .map((feature) => ({
          id: feature.properties.id,
          name: feature.properties.name,
          title: feature.properties.name,
          typeId: feature.properties.object_id,
          typeName: feature.properties.object_name,
          longitude: feature.geometry.coordinates[0],
          latitude: feature.geometry.coordinates[1],
        }))
        .filter(
          (loc) =>
            isFinite(loc.latitude) &&
            isFinite(loc.longitude) &&
            loc.latitude >= -90 &&
            loc.latitude <= 90 &&
            loc.longitude >= -180 &&
            loc.longitude <= 180
        ) ?? [],
    [data]
  );

  const filteredGeoJson = useMemo(() => data ? filterAdminLocations(data, {
    searchQuery,
    hiddenTypeIds,
    sourceType,
    fieldFilters,
    fieldChoices,
    fieldTypeIds,
  }) : null, [data, searchQuery, hiddenTypeIds, sourceType, fieldFilters, fieldChoices, fieldTypeIds]);
  const filteredLocations = useMemo(() => {
    const ids = new Set(filteredGeoJson?.features.map((feature) => feature.properties.id));
    return locations.filter((location) => ids.has(location.id));
  }, [locations, filteredGeoJson]);

  // All locations of each type, whatever the other filters
  const locationCountsByType = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const location of locations) {
      if (location.typeId) counts[location.typeId] = (counts[location.typeId] ?? 0) + 1;
    }
    return counts;
  }, [locations]);

  // How many of the locations to bulk delete each type has
  const bulkDeleteTypeCounts = useMemo(() => {
    if (!bulkDeleteIds) return [];
    const ids = new Set(bulkDeleteIds);
    const counts = new Map<string, number>();
    for (const location of locations) {
      if (!ids.has(location.id)) continue;
      const typeName = location.typeName ?? messages.adminLocations.noLocationType;
      counts.set(typeName, (counts.get(typeName) ?? 0) + 1);
    }
    return Array.from(counts, ([typeName, count]) => ({ typeName, count }))
      .sort((a, b) => b.count - a.count);
  }, [bulkDeleteIds, locations, messages]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredLocations.length / ITEMS_PER_PAGE)
  );

  const paginatedLocations = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredLocations.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [currentPage, filteredLocations]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, hiddenTypeIds, fieldFilters, sourceType]);

  useEffect(() => {
    setCurrentPage((page) => Math.min(page, totalPages));
  }, [totalPages]);

  // Show the page of the initially selected location once locations load
  useEffect(() => {
    if (!initialLocationId) return;
    const index = locations.findIndex((location) => location.id === initialLocationId);
    if (index >= 0) setCurrentPage(Math.floor(index / ITEMS_PER_PAGE) + 1);
  }, [initialLocationId, locations]);

  const selectLocation = (id: string) => {
    if (addMode) {
      if (addDraft || polygonNodes.length > 0) toast("Uuden kohteen luonti peruttu");
      setAddMode(false);
      setAddDraft(null);
      setPolygonNodes([]);
      setPolygonParts([]);
      setLocationTypeMode("point");
    }

    const filteredIndex = filteredLocations.findIndex((location) => location.id === id);
    if (filteredIndex >= 0) {
      setCurrentPage(Math.floor(filteredIndex / ITEMS_PER_PAGE) + 1);
    }

    setSelectedId(id);
    setEditId(id);
  };

  // When relocating, replace the edited location's coords with pickedLngLat on the map
  const displayLocations = useMemo(() => {
    if (!pickedLngLat || !editId) return filteredLocations;
    return filteredLocations.map((l) =>
      l.id === editId
        ? { ...l, longitude: pickedLngLat.longitude, latitude: pickedLngLat.latitude }
        : l
    );
  }, [filteredLocations, pickedLngLat, editId]);

  // Ghost marker = original position of the location being relocated
  const ghostMarker = useMemo(() => {
    if (!relocateMode || !pickedLngLat || !editId) return undefined;
    const orig = locations.find((l) => l.id === editId);
    return orig ? { longitude: orig.longitude, latitude: orig.latitude } : undefined;
  }, [relocateMode, pickedLngLat, editId, locations]);

  // Shown below the list
  const pagination = filteredLocations.length > ITEMS_PER_PAGE && (
    <div className="locations-sidebar-card flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="locations-outline-button"
        disabled={currentPage === 1}
        onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
      >
        {messages.adminLocations.previous}
      </Button>
      <div className="text-sm text-muted-foreground">
        {messages.adminLocations.page} {currentPage} / {totalPages}
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="locations-outline-button"
        disabled={currentPage === totalPages}
        onClick={() =>
          setCurrentPage((page) => Math.min(totalPages, page + 1))
        }
      >
        {messages.adminLocations.next}
      </Button>
    </div>
  );

  return (
    <PageTemplate mode="fullScreen">
      <div className="locations-page flex-none px-4 py-6">
        <PageIntro
          title={messages.adminLocations.title}
          description={messages.adminLocations.description}
          actions={!addMode && !showDeleted ? (
            <Button
              variant="outline"
              className="locations-outline-button"
              type="button"
              onClick={() => {
                setAddMode((current) => {
                  const next = !current;
                  if (next) {
                    setEditId(null);
                    setSelectedId(null);
                    setRelocateMode(false);
                    setPickedLngLat(null);
                  } else {
                    setAddDraft(null);
                  }
                  return next;
                });
              }}
            >
              <Plus className="h-4 w-4" />
              {messages.adminLocations.addLocation}
            </Button>
          ) : undefined}
        />
        <PageGuide
          id="locations"
          className="mt-6"
          title={messages.adminLocations.guideTitle}
          description={messages.adminLocations.guideDescription}
          steps={messages.adminLocations.guideSteps}
        />
        <LocationsTabs
          organizationId={organizationId}
          useCaseId={params.useCaseId}
          active={showDeleted ? "deleted" : "locations"}
          className="mt-6"
        />
      </div>
      {showDeleted && (
        <div className="locations-page px-4 pb-6">
          <DeletedLocationsView
            organizationId={organizationId}
            useCaseId={params.useCaseId}
          />
        </div>
      )}
      {!showDeleted && isLoading && (
        <div className="flex items-center justify-center h-96">
          <p className="text-muted-foreground">{messages.adminLocations.loadingLocations}</p>
        </div>
      )}

      {!showDeleted && isError && (
        <div className="flex items-center justify-center h-96">
          <p className="text-destructive">{messages.adminLocations.loadError}</p>
        </div>
      )}

      {!showDeleted && !isLoading && !isError && (
        <SplitMapLayout
          map={
            <AdminMapView
              locations={displayLocations}
              geoJson={filteredGeoJson}
              mapSettings={useCaseQuery.data?.map_settings ?? null}
              selectedId={selectedId}
              onMarkerClick={selectLocation}
              addMode={(addMode && locationTypeMode === "point") || relocateMode}
              ghostMarker={ghostMarker}
              draftMarker={addDraft ?? undefined}
              polygonNodes={
                relocateMode
                  ? undefined  // relocate takes priority over polygon draw
                  : (addMode && locationTypeMode === "polygon")
                  ? polygonNodes
                  : (editId && editLocationTypeMode === "polygon")
                  ? editPolygonNodes
                  : undefined
              }
              polygonParts={
                (addMode && locationTypeMode === "polygon")
                  ? polygonParts
                  : (editId && editLocationTypeMode === "polygon")
                  ? editPolygonParts
                  : undefined
              }
              onPolygonNodeAdd={(coord) => {
                if (addMode && locationTypeMode === "polygon") {
                  setPolygonNodes((prev) => [...prev, coord]);
                } else if (editId && editLocationTypeMode === "polygon") {
                  setEditPolygonNodes((prev) => [...prev, coord]);
                }
              }}
              onMapClick={(lngLat) => {
                if (relocateMode) {
                  setPickedLngLat(lngLat);
                  return;
                }
                if (!addMode) return;
                setEditId(null);
                setAddDraft(lngLat);
              }}
            />
          }
          rightPanel={
            addMode ? (
              <LocationEditPanel
                key={`add:${locationTypeMode}:${addDraft ? `${addDraft.longitude}:${addDraft.latitude}` : "empty"}`}
                mode="add"
                lngLat={addDraft ?? undefined}
                organizationId={organizationId}
                useCaseId={params.useCaseId}
                onCoordinatesChange={setAddDraft}
                onClose={() => { setAddDraft(null); setAddMode(false); setPolygonNodes([]); setPolygonParts([]); setLocationTypeMode("point"); }}
                onSaved={(newId) => {
                  setAddDraft(null);
                  setAddMode(false);
                  setPolygonNodes([]);
                  setPolygonParts([]);
                  setLocationTypeMode("point");
                  if (newId) setSelectedId(newId);
                }}
                locationTypeMode={locationTypeMode}
                onLocationTypeModeChange={(type) => {
                  setLocationTypeMode(type);
                  setPolygonNodes([]);
                  setPolygonParts([]);
                  setAddDraft(null);
                }}
                polygonNodes={polygonNodes}
                onPolygonNodesChange={setPolygonNodes}
                polygonParts={polygonParts}
                onPolygonPartsChange={setPolygonParts}
              />
            ) : editId ? (
              <LocationEditPanel
                key={`edit:${editId}`}
                mode="edit"
                locationId={editId}
                organizationId={organizationId}
                useCaseId={params.useCaseId}
                onCoordinatesChange={setPickedLngLat}
                onClose={() => { setEditId(null); setRelocateMode(false); setPickedLngLat(null); setEditPolygonNodes([]); setEditPolygonParts([]); setEditLocationTypeMode("point"); }}
                onSaved={() => { setRelocateMode(false); setPickedLngLat(null); }}
                onDelete={() => {
                  const loc = locations.find((l) => l.id === editId);
                  if (loc) setDeleteTarget({ id: loc.id, name: loc.name });
                  setDeleteDialogOpen(true);
                }}
                relocateMode={relocateMode}
                onToggleRelocate={() => setRelocateMode((v) => !v)}
                onConfirmRelocate={() => setRelocateMode(false)}
                onCancelRelocate={() => { setRelocateMode(false); setPickedLngLat(null); }}
                pickedLngLat={pickedLngLat ?? undefined}
                locationTypeMode={editLocationTypeMode}
                onLocationTypeModeChange={(type) => {
                  setEditLocationTypeMode(type);
                  setEditPolygonNodes([]);
                  setEditPolygonParts([]);
                  if (type === "polygon") setRelocateMode(false);
                }}
                polygonNodes={editPolygonNodes}
                onPolygonNodesChange={setEditPolygonNodes}
                polygonParts={editPolygonParts}
                onPolygonPartsChange={setEditPolygonParts}
              />
            ) : undefined
          }
        >
          <div className="space-y-4 p-1">
            <div className="locations-sidebar-card space-y-3 rounded-xl border border-gray-200 bg-white p-4">
              <Input
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder={messages.adminLocations.searchPlaceholder}
                aria-label={messages.adminLocations.searchAriaLabel}
              />
              {locationTypes.length > 1 && (
                <div className="space-y-2">
                  <div className="text-xs text-muted-foreground">
                    {messages.adminLocations.typeFilter}
                  </div>
                  <LocationTypeChips
                    types={locationTypes}
                    counts={locationCountsByType}
                    isActive={(typeId) => !hiddenTypeIds.includes(typeId)}
                    onToggle={(typeId) => {
                      if (!hiddenTypeIds.includes(typeId) &&
                        hiddenTypeIds.length + 1 >= locationTypes.length) return;
                      if (!hiddenTypeIds.includes(typeId)) {
                        setFieldFilters((current) => Object.fromEntries(
                          Object.entries(current).filter(([fieldId]) => fieldTypeIds[fieldId] !== typeId)
                        ));
                      }
                      setHiddenTypeIds((current) => {
                        if (current.includes(typeId)) {
                          return current.filter((id) => id !== typeId);
                        }
                        // At least one type must stay visible
                        return current.length + 1 >= locationTypes.length
                          ? current
                          : [...current, typeId];
                      });
                    }}
                  />
                </div>
              )}
              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="locations-outline-button w-full"
                  onClick={() => setFiltersOpen(true)}
                >
                  <SlidersHorizontal className="h-4 w-4 mr-2" />
                  {messages.adminLocations.filters}
                  {dialogFilterCount > 0 && ` (${dialogFilterCount})`}
                </Button>
                {activeFilterCount > 0 && (
                  <Button type="button" variant="ghost" size="sm" className="w-full" onClick={clearFilters}>
                    {messages.adminLocations.clearFilters}
                  </Button>
                )}
              </div>
              {(activeFieldChoices.length > 0 || sourceType !== "all") && (
                <div className="flex flex-wrap gap-2">
                  {activeFieldChoices.map(({ fieldId, index, label }) => (
                    <Button
                      key={`${fieldId}-${index}`}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-auto max-w-full gap-1.5 whitespace-normal px-2.5 py-1.5 text-left text-xs"
                      aria-label={`${messages.adminLocations.removeFilter}: ${label}`}
                      onClick={() => setFieldFilters((current) => ({
                        ...current,
                        [fieldId]: (current[fieldId] ?? []).filter((value) => value !== index),
                      }))}
                    >
                      {label}<X className="h-3 w-3 shrink-0" />
                    </Button>
                  ))}
                  {sourceType !== "all" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-auto gap-1.5 px-2.5 py-1.5 text-xs"
                      aria-label={`${messages.adminLocations.removeFilter}: ${sourceLabels[sourceType]}`}
                      onClick={() => setSourceType("all")}
                    >
                      {sourceLabels[sourceType]}<X className="h-3 w-3" />
                    </Button>
                  )}
                </div>
              )}
              {fieldsQuery.isError && (
                <p role="alert" className="text-sm text-destructive">
                  {messages.adminLocations.filtersLoadError}
                </p>
              )}
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {filteredLocations.length === 0
                    ? messages.adminLocations.noSearchResults
                    : `${messages.adminLocations.showingResults} ${Math.min((currentPage - 1) * ITEMS_PER_PAGE + 1, filteredLocations.length)}-${Math.min(currentPage * ITEMS_PER_PAGE, filteredLocations.length)} / ${filteredLocations.length}`}
                </span>
                <div className="flex items-center gap-2">
                  {activeFilterCount > 0 && filteredLocations.length > 0 && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-muted-foreground"
                          aria-label={messages.adminLocations.moreActions}
                          title={messages.adminLocations.moreActions}
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onClick={() => setBulkDeleteIds(filteredLocations.map((location) => location.id))}
                        >
                          <Trash2 className="h-4 w-4 mr-2 text-destructive" />
                          {messages.adminLocations.bulkDelete.replace(
                            "{count}",
                            String(filteredLocations.length)
                          )}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              </div>
            </div>

            <AdminList
              items={paginatedLocations.map((location) => ({
                id: location.id,
                title: location.title,
                description: locationTypes.length > 1 ? location.typeName : undefined,
                actions: undefined,
              }))}
              emptyMessage={
                activeFilterCount > 0
                  ? messages.adminLocations.noSearchResults
                  : messages.adminLocations.noLocationsYet
              }
              selectedId={selectedId}
              onSelect={selectLocation}
            />

            {pagination}
          </div>
        </SplitMapLayout>
      )}

      <Dialog open={filtersOpen} onOpenChange={setFiltersOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{messages.adminLocations.filters}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {messages.adminLocations.filterDescription}
          </p>
          <div className="space-y-2">
            <label htmlFor="location-source-filter" className="text-sm font-medium">
              {messages.adminLocations.sourceFilter}
            </label>
            <Select
              value={sourceType}
              onValueChange={(value) => {
                if (value === "all" || value === "manual" || value === "datasource") {
                  setSourceType(value);
                }
              }}
            >
              <SelectTrigger id="location-source-filter">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{sourceLabels.all}</SelectItem>
                <SelectItem value="manual">{sourceLabels.manual}</SelectItem>
                <SelectItem value="datasource">{sourceLabels.datasource}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {fieldsQuery.isError || locationTypesQuery.isError ? (
            <div role="alert" className="space-y-2 text-sm text-destructive">
              <p>{messages.adminLocations.filtersLoadError}</p>
              <Button type="button" variant="outline" onClick={() => {
                void fieldsQuery.refetch();
                void locationTypesQuery.refetch();
              }}>
                {messages.adminLocations.retryFilters}
              </Button>
            </div>
          ) : (
            <FieldMaterials
              organizationId={organizationId}
              useCaseId={params.useCaseId}
              selectedValues={fieldFilters}
              onSelectionChange={setFieldFilters}
              selectedTypeIds={locationTypes
                .filter((type) => !hiddenTypeIds.includes(type.id))
                .map((type) => type.id)}
            />
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={clearFilters}>
              {messages.adminLocations.clearFilters}
            </Button>
            <Button type="button" onClick={() => setFiltersOpen(false)}>
              {messages.adminLocations.showResults} ({filteredLocations.length})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={deleteDialogOpen}
        onOpenChange={(open) => {
          setDeleteDialogOpen(open);
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{messages.adminLocations.deleteConfirmTitle}</DialogTitle>
          </DialogHeader>

          <div className="text-sm text-muted-foreground">
            {deleteTarget?.name
              ? messages.adminLocations.deleteConfirmNamed.replace("{name}", deleteTarget.name)
              : messages.adminLocations.deleteConfirmUnnamed}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="locations-outline-button"
              onClick={() => setDeleteDialogOpen(false)}
              disabled={deleteMutation.isPending}
            >
              {messages.adminLocationPanel.cancel}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="locations-primary-button"
              isLoading={deleteMutation.isPending}
              disabled={!deleteTarget?.id || deleteMutation.isPending}
              onClick={() => {
                if (!deleteTarget?.id) return;
                deleteMutation.mutate(deleteTarget.id);
              }}
            >
              {messages.adminLocations.delete}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={bulkDeleteIds !== null}
        onOpenChange={(open) => {
          if (!open && !bulkDeleteMutation.isPending) setBulkDeleteIds(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {countMessage(
                bulkDeleteIds?.length ?? 0,
                messages.adminLocations.bulkDeleteTitleOne,
                messages.adminLocations.bulkDeleteTitleMany
              )}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm text-muted-foreground">
            <p>{messages.adminLocations.bulkDeleteDescription}</p>
            <ul className="space-y-1">
              {bulkDeleteTypeCounts.map(({ typeName, count }) => (
                <li key={typeName} className="flex justify-between gap-4">
                  <span className="break-words">{typeName}</span>
                  <span className="font-medium text-foreground">{count}</span>
                </li>
              ))}
            </ul>
            <p>{messages.adminLocations.bulkDeleteUndoHint}</p>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="locations-outline-button"
              onClick={() => setBulkDeleteIds(null)}
              disabled={bulkDeleteMutation.isPending}
            >
              {messages.adminLocationPanel.cancel}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="locations-primary-button"
              isLoading={bulkDeleteMutation.isPending}
              disabled={!bulkDeleteIds?.length || bulkDeleteMutation.isPending}
              onClick={() => {
                if (bulkDeleteIds?.length) bulkDeleteMutation.mutate(bulkDeleteIds);
              }}
            >
              {messages.adminLocations.delete}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageTemplate>
  );
};

export default LocationsPage;
