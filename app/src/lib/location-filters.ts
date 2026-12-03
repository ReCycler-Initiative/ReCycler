import { parseFeatureFields } from "@/components/map/location-feature";
import type { LocationGeoJsonCollection } from "@/types";
import type { z } from "zod";

// OR within a field, AND between fields of the same type. Once typed filters
// are active, only types with selections match; untyped fields apply to all.
export function filterFeaturesByFieldValues<
  G extends GeoJSON.Geometry,
  P extends GeoJSON.GeoJsonProperties,
>(
  fieldFilters: Record<string, number[]>,
  fieldChoices: Record<string, string[]>,
  fieldTypeIds: Record<string, string | null>,
  collection: GeoJSON.FeatureCollection<G, P>
): GeoJSON.FeatureCollection<G, P> {
  const activeFilters = Object.entries(fieldFilters).filter(
    ([fieldId, indices]) => indices.length > 0 && fieldChoices[fieldId] !== undefined
  );
  if (activeFilters.length === 0) return collection;

  const untypedFilters = activeFilters.filter(([fieldId]) => !fieldTypeIds[fieldId]);
  const typedFilters = activeFilters.filter(([fieldId]) => fieldTypeIds[fieldId]);
  const features = collection.features.filter((feature) => {
    const fields = parseFeatureFields(feature.properties?.fields);
    const matches = ([fieldId, indices]: [string, number[]]) => {
      const field = fields.find((candidate) => candidate.id === fieldId);
      if (!field) return false;
      const choices = fieldChoices[fieldId];
      return indices.some((index) => {
        const value = choices[index];
        return Boolean(value) && field.value.includes(value);
      });
    };

    if (!untypedFilters.every(matches)) return false;
    if (typedFilters.length === 0) return true;
    const ownFilters = typedFilters.filter(
      ([fieldId]) => fieldTypeIds[fieldId] === feature.properties?.object_id
    );
    return ownFilters.length > 0 && ownFilters.every(matches);
  });
  return { ...collection, features };
}

export type LocationSourceFilter = "all" | "manual" | "datasource";

export function filterAdminLocations(
  collection: z.infer<typeof LocationGeoJsonCollection>,
  filters: {
    searchQuery: string;
    hiddenTypeIds: string[];
    sourceType: LocationSourceFilter;
    fieldFilters: Record<string, number[]>;
    fieldChoices: Record<string, string[]>;
    fieldTypeIds: Record<string, string | null>;
  }
): z.infer<typeof LocationGeoJsonCollection> {
  const query = filters.searchQuery.trim().toLocaleLowerCase("fi");
  const features = collection.features.filter(({ geometry, properties }) => {
    const [lng, lat] = geometry.coordinates;
    return Number.isFinite(lng) && Number.isFinite(lat) &&
      lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90 &&
      (!properties.object_id || !filters.hiddenTypeIds.includes(properties.object_id)) &&
      properties.name.toLocaleLowerCase("fi").includes(query) &&
      (filters.sourceType === "all" || properties.source_type === filters.sourceType);
  });
  return filterFeaturesByFieldValues(
    filters.fieldFilters,
    filters.fieldChoices,
    filters.fieldTypeIds,
    { ...collection, features }
  );
}
