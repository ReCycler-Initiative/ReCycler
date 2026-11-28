"use client";

import GeocoderControl from "@/components/geocoder-control";
import { MapStyleControl } from "@/components/map-style-control";
import { MaterialsPageContent } from "@/components/materials-page";
import { SelectedMaterialsControl } from "@/components/selected-materials-control";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import OnboardingHint from "@/components/ui/onboarding-hint";
import { useLocale, useMessages } from "@/i18n/locale-provider";
import { useUser } from "@auth0/nextjs-auth0";
import { Loader2Icon } from "lucide-react";
import { GeolocateControl as TGeolocateControl } from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { distanceMeters } from "@/lib/distance";
import { getLocalizedMaterialName } from "@/lib/material-translations";
import { resolveUseCaseMapSettings } from "@/lib/map-settings";
import LocationDetails from "./location-details";
import { BADGE_OFFSET, MARKER_STYLE, NumberedPin } from "./numbered-pin";
import { getOpenStatus, parseFeatureFields, parseFeatureMaterials } from "./location-feature";
import {
  usePathname,
  useParams,
  useRouter,
  useSearchParams
} from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getFields } from "@/services/api";
import { trackUsageEvent } from "@/lib/usage-analytics";
import { UseCaseMapSettings } from "@/types";
import Map, {
  CircleLayer,
  FillLayer,
  FullscreenControl,
  GeolocateControl,
  Layer,
  LineLayer,
  MapboxGeoJSONFeature,
  MapRef,
  Marker,
  NavigationControl,
  Popup,
  ScaleControl,
  Source,
  SymbolLayer,
  useMap,
} from "react-map-gl";

// Custom icon loader for collection points
const CollectionPointIcon = ({ iconUrl }: { iconUrl?: string }) => {
  const { current: map } = useMap();

  useEffect(() => {
    if (!map) return;
    let cancelled = false;
    let loading = false;
    if (map.hasImage("collection-point")) map.removeImage("collection-point");

    const loadIcon = (url = iconUrl || "/images/collection-point.png") => {
      if (cancelled || loading || map.hasImage("collection-point")) return;
      loading = true;
      map.loadImage(url, (error, image) => {
        loading = false;
        if (cancelled) return;
        if (error || !image) {
          if (url !== "/images/collection-point.png") {
            loadIcon("/images/collection-point.png");
          }
          return;
        }
        if (!map.hasImage("collection-point")) {
          map.addImage("collection-point", image);
        }
      });
    };

    const onStyleImageMissing = () => loadIcon();

    loadIcon();
    map.on("styleimagemissing", onStyleImageMissing);
    return () => {
      cancelled = true;
      map.off("styleimagemissing", onStyleImageMissing);
    };
  }, [map, iconUrl]);

  return null;
};

// Style for rendering point features (icons)
const layerStyle: SymbolLayer = {
  id: "point",
  type: "symbol",
  source: "collection_spots",
  layout: {
    "icon-image": "collection-point",
    "icon-size": 0.1,
  },
};

// Style for highlighting features that match all selected materials
const highlighLayer: CircleLayer = {
  id: "point2",
  type: "circle",
  source: "collection_spots",
  paint: {
    "circle-color": "#f1f075",
    "circle-radius": [
      "case",
      ["==", ["get", "has_all_materials"], true],
      25,
      0,
    ],
    "circle-stroke-width": 1,
    "circle-stroke-color": "#FFD700",
    "circle-stroke-opacity": 1,
  },
};

// Style for cluster circles
const clusters: CircleLayer = {
  id: "clusters",
  type: "circle",
  source: "collection_spots",
  filter: ["has", "point_count"],
  paint: {
    "circle-color": [
      "step",
      ["get", "point_count"],
      "#f28cb1",
      100,
      "#f1f075",
      750,
      "#51bbd6",
    ],
    "circle-radius": ["step", ["get", "point_count"], 20, 100, 30, 750, 40],
    "circle-stroke-width": 2,
    "circle-stroke-color": "#ffffff",
    "circle-stroke-opacity": 0.5,
  },
};

// Style for displaying cluster counts (numbers inside clusters)
const clusterCount: SymbolLayer = {
  id: "cluster-count",
  type: "symbol",
  source: "collection_spots",
  filter: ["has", "point_count"],
  layout: {
    "text-field": ["get", "point_count_abbreviated"],
    "text-size": 12,
  },
};

// Colored dot in top-right of icon: green=open, orange=closing soon, gray=closed
const openStatusLayer: CircleLayer = {
  id: "open-status",
  type: "circle",
  source: "collection_spots",
  filter: ["all", ["!", ["has", "point_count"]], ["!=", ["get", "open_status"], null]],
  paint: {
    "circle-color": [
      "case",
      ["==", ["get", "open_status"], "open"], "#22c55e",
      ["==", ["get", "open_status"], "closing_soon"], "#f97316",
      "#9ca3af",
    ],
    "circle-radius": 5,
    "circle-stroke-width": 1.5,
    "circle-stroke-color": "#ffffff",
    "circle-translate": [16, -16],
  },
};

const areaFillLayer: FillLayer = {
  id: "source-areas-fill",
  type: "fill",
  source: "collection_shapes",
  filter: [
    "any",
    ["==", ["geometry-type"], "Polygon"],
    ["==", ["geometry-type"], "MultiPolygon"],
  ],
  paint: {
    "fill-color": "#ef4444",
    "fill-opacity": 0.2,
  },
};

const areaOutlineLayer: LineLayer = {
  id: "source-areas-line",
  type: "line",
  source: "collection_shapes",
  filter: [
    "any",
    ["==", ["geometry-type"], "Polygon"],
    ["==", ["geometry-type"], "MultiPolygon"],
    ["==", ["geometry-type"], "LineString"],
    ["==", ["geometry-type"], "MultiLineString"],
  ],
  paint: {
    "line-color": "#b91c1c",
    "line-width": 3,
    "line-opacity": 0.9,
  },
};

const selectedAreaFillLayer: FillLayer = {
  id: "selected-source-areas-fill",
  type: "fill",
  source: "selected_shapes",
  filter: [
    "any",
    ["==", ["geometry-type"], "Polygon"],
    ["==", ["geometry-type"], "MultiPolygon"],
  ],
  paint: {
    "fill-color": "#facc15",
    "fill-opacity": 0.38,
  },
};

const selectedAreaOutlineLayer: LineLayer = {
  id: "selected-source-areas-line",
  type: "line",
  source: "selected_shapes",
  filter: [
    "any",
    ["==", ["geometry-type"], "Polygon"],
    ["==", ["geometry-type"], "MultiPolygon"],
    ["==", ["geometry-type"], "LineString"],
    ["==", ["geometry-type"], "MultiLineString"],
  ],
  paint: {
    "line-color": "#f59e0b",
    "line-width": 5,
    "line-opacity": 1,
  },
};

const selectedPointLayer: CircleLayer = {
  id: "selected-point",
  type: "circle",
  source: "selected_point",
  paint: {
    "circle-color": "#fde68a",
    "circle-radius": 18,
    "circle-stroke-width": 3,
    "circle-stroke-color": "#f59e0b",
    "circle-opacity": 0.95,
  },
};

const filterFeaturesBySelectedMaterials = (
  materials: number[],
  collectionSpots: GeoJSON.FeatureCollection<GeoJSON.Geometry>
): GeoJSON.FeatureCollection<GeoJSON.Geometry> => {
  if (materials.length === 0) {
    return collectionSpots;
  }

  const features = collectionSpots.features
    ?.filter((feature: any) => {
      const featureMaterials = parseFeatureMaterials(
        feature.properties?.materials
      );
      return featureMaterials.some((material) =>
        materials.includes(material.code)
      );
    })
    .map((feature: any) => {
      const featureMaterials = parseFeatureMaterials(
        feature.properties?.materials
      );

      return {
        ...feature,
        properties: {
          ...feature.properties,
          has_all_materials: materials.every((material) =>
            featureMaterials.map((f) => f.code).includes(material)
          ),
        },
      };
    });

  return {
    ...collectionSpots,
    features,
  };
};

// Filter features by field-based selections — indices resolved to string values via fieldChoices.
// Selections on a type's fields only apply to locations of that type; once any typed selection
// is active, types without selections are hidden. Fields without a type apply to every location.
const filterFeaturesByFieldValues = (
  fieldFilters: Record<string, number[]>,
  fieldChoices: Record<string, string[]>,
  fieldTypeIds: Record<string, string | null>,
  collectionSpots: GeoJSON.FeatureCollection<GeoJSON.Geometry>
): GeoJSON.FeatureCollection<GeoJSON.Geometry> => {
  const activeFilters = Object.entries(fieldFilters).filter(
    ([fieldId, indices]) => indices.length > 0 && fieldChoices[fieldId] !== undefined
  );
  if (activeFilters.length === 0) return collectionSpots;

  const untypedFilters = activeFilters.filter(([fieldId]) => !fieldTypeIds[fieldId]);
  const typedFilters = activeFilters.filter(([fieldId]) => fieldTypeIds[fieldId]);

  const matches = (fields: ReturnType<typeof parseFeatureFields>) =>
    ([fieldId, selectedIndices]: [string, number[]]) => {
      const field = fields.find((f) => f.id === fieldId);
      if (!field) return false;
      const choices = fieldChoices[fieldId] ?? [];
      const selectedValues = selectedIndices.map((i) => choices[i]).filter(Boolean);
      return selectedValues.some((v) => field.value.includes(v));
    };

  const features = collectionSpots.features?.filter((feature: any) => {
    const fields = parseFeatureFields(feature.properties?.fields);
    if (!untypedFilters.every(matches(fields))) return false;
    if (typedFilters.length === 0) return true;

    const typeId = feature.properties?.object_id;
    const ownFilters = typedFilters.filter(([fieldId]) => fieldTypeIds[fieldId] === typeId);
    return ownFilters.length > 0 && ownFilters.every(matches(fields));
  });

  return { ...collectionSpots, features };
};

const filterFeaturesByTypes = (
  typeIds: string[],
  collectionSpots: GeoJSON.FeatureCollection<GeoJSON.Geometry>
): GeoJSON.FeatureCollection<GeoJSON.Geometry> => {
  if (typeIds.length === 0) return collectionSpots;
  const features = collectionSpots.features?.filter((feature: any) =>
    typeIds.includes(feature.properties?.object_id)
  );
  return { ...collectionSpots, features };
};

// Apply both legacy material filter and field-based filter (AND between the two)
// Also computes is_open property from opening_hours fields for map marker styling
const applyAllFilters = (
  materials: number[],
  typeIds: string[],
  fieldFilters: Record<string, number[]>,
  fieldChoices: Record<string, string[]>,
  fieldTypeIds: Record<string, string | null>,
  geoJson: GeoJSON.FeatureCollection<GeoJSON.Geometry>
): GeoJSON.FeatureCollection<GeoJSON.Geometry> => {
  const afterMaterials = filterFeaturesBySelectedMaterials(materials, geoJson);
  const afterTypes = filterFeaturesByTypes(typeIds, afterMaterials);
  const afterFields = filterFeaturesByFieldValues(
    fieldFilters,
    fieldChoices,
    fieldTypeIds,
    afterTypes
  );

  // Annotate each feature with is_open based on opening_hours field
  const features = afterFields.features?.map((feature: any) => {
    const fields = parseFeatureFields(feature.properties?.fields);
    const ohField = fields.find((f) => f.field_type === "opening_hours");
    const openStatus = ohField && ohField.value.length > 0 ? getOpenStatus(ohField.value) : null;
    return {
      ...feature,
      properties: {
        ...feature.properties,
        open_status: openStatus,
      },
    };
  });

  return { ...afterFields, features };
};

const buildShapeCollection = (
  geoJson: GeoJSON.FeatureCollection<GeoJSON.Geometry>
): GeoJSON.FeatureCollection<GeoJSON.Geometry> => {
  const features = geoJson.features.flatMap((feature) => {
    const sourceGeometry = (feature.properties as Record<string, unknown> | undefined)
      ?.source_geometry as GeoJSON.Geometry | undefined;

    if (!sourceGeometry || sourceGeometry.type === "Point") {
      return [];
    }

    const pointGeometry = feature.geometry;
    if (pointGeometry.type !== "Point") {
      return [];
    }

    return [{
      type: "Feature" as const,
      geometry: sourceGeometry,
      properties: {
        ...feature.properties,
        popup_lon: pointGeometry.coordinates[0],
        popup_lat: pointGeometry.coordinates[1],
      },
    }];
  });

  return {
    type: "FeatureCollection",
    features,
  };
};

const buildSelectedShapeCollection = (
  geoJson: GeoJSON.FeatureCollection<GeoJSON.Geometry>,
  selectedId: string | null | undefined
): GeoJSON.FeatureCollection<GeoJSON.Geometry> | null => {
  if (!selectedId) return null;

  const features = buildShapeCollection(geoJson).features.filter(
    (feature) => feature.properties?.id === selectedId
  );

  if (features.length === 0) return null;

  return {
    type: "FeatureCollection",
    features,
  };
};

const buildSelectedPointCollection = (
  geoJson: GeoJSON.FeatureCollection<GeoJSON.Geometry>,
  selectedId: string | null | undefined
): GeoJSON.FeatureCollection<GeoJSON.Geometry> | null => {
  if (!selectedId) return null;

  const features = geoJson.features.filter(
    (feature) => feature.properties?.id === selectedId && feature.geometry.type === "Point"
  );

  if (features.length === 0) return null;

  return {
    type: "FeatureCollection",
    features,
  };
};

type PopupState = {
  feature: MapboxGeoJSONFeature;
  longitude: number;
  latitude: number;
};

type LocationsMapProps = {
  geoJson: GeoJSON.FeatureCollection<GeoJSON.Geometry> | null;
  mapSettings?: UseCaseMapSettings | null;
};

export default function LocationsMap({ geoJson, mapSettings }: LocationsMapProps) {
  const { locale } = useLocale();
  const messages = useMessages();
  const { user } = useUser();
  const [mapLoaded, setMapLoaded] = useState(false);
  const [styleLoaded, setStyleLoaded] = useState(true);
  const [details, setDetails] = useState<PopupState | null>(null);
  // Latest position from the geolocate control, for distances in the popup.
  const [userPosition, setUserPosition] = useState<{ lat: number; lng: number } | null>(null);
  const [mapStyle, setStyle] = useState<"detail" | "satellite">("detail");
  const mapRef = useRef<MapRef>(null);
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams<{ organizationId?: string; useCaseId?: string }>();
  const searchParams = useSearchParams();
  const searchParamsKey = searchParams.toString();
  const currentResultsHref = searchParamsKey ? `${pathname}?${searchParamsKey}` : pathname;
  const materialsParam = searchParams.get("materials") ?? "";
  const selectedMaterials = useMemo(
    () => materialsParam.split(",").filter(Boolean).map((code) => +code),
    [materialsParam]
  );
  const typesParam = searchParams.get("types") ?? "";
  const selectedTypeIds = useMemo(
    () => typesParam.split(",").filter(Boolean),
    [typesParam]
  );

  // Parse field_<fieldId> URL params into a Record (values are indices)
  const selectedFieldFilters = useMemo<Record<string, number[]>>(() => {
    const filters: Record<string, number[]> = {};
    searchParams.forEach((value, key) => {
      if (key.startsWith("field_")) {
        const fieldId = key.slice("field_".length);
        filters[fieldId] = value.split(",").filter(Boolean).map(Number);
      }
    });
    return filters;
  }, [searchParams]);

  const { data: fieldsData } = useQuery({
    queryKey: ["fields", params.organizationId, params.useCaseId],
    queryFn: () => getFields(params.organizationId!, params.useCaseId!),
    enabled: !!(params.organizationId && params.useCaseId),
    staleTime: Infinity,
  });

  const fieldChoices = useMemo(() => {
    const choices: Record<string, string[]> = {};
    for (const field of fieldsData ?? []) {
      if (field.field_type === "multi_select") {
        choices[field.id] = field.options?.choices ?? [];
      }
    }
    return choices;
  }, [fieldsData]);

  const fieldTypeIds = useMemo(() => {
    const typeIds: Record<string, string | null> = {};
    for (const field of fieldsData ?? []) typeIds[field.id] = field.object_id ?? null;
    return typeIds;
  }, [fieldsData]);

  const [showMaterials, setShowMaterials] = useState(false);
  const [pendingResultsHref, setPendingResultsHref] = useState(currentResultsHref);
  const previousSearchParamsKey = useRef(searchParamsKey);
  const selectedLocationId =
    typeof details?.feature.properties?.id === "string"
      ? details.feature.properties.id
      : null;
  const filteredGeoJson = useMemo(() => {
    if (!geoJson) return null;
    return applyAllFilters(
      selectedMaterials,
      selectedTypeIds,
      selectedFieldFilters,
      fieldChoices,
      fieldTypeIds,
      geoJson
    );
  }, [fieldChoices, fieldTypeIds, geoJson, selectedFieldFilters, selectedMaterials, selectedTypeIds]);
  const shapeGeoJson = useMemo(() => {
    if (!filteredGeoJson) return null;
    return buildShapeCollection(filteredGeoJson);
  }, [filteredGeoJson]);
  const selectedShapeGeoJson = useMemo(() => {
    if (!filteredGeoJson) return null;
    return buildSelectedShapeCollection(filteredGeoJson, selectedLocationId);
  }, [filteredGeoJson, selectedLocationId]);
  const selectedPointGeoJson = useMemo(() => {
    if (!filteredGeoJson) return null;
    return buildSelectedPointCollection(filteredGeoJson, selectedLocationId);
  }, [filteredGeoJson, selectedLocationId]);
  const resolvedMapSettings = useMemo(
    () => resolveUseCaseMapSettings(mapSettings),
    [mapSettings]
  );

  useEffect(() => {
    setPendingResultsHref(currentResultsHref);
  }, [currentResultsHref]);

  useEffect(() => {
    if (previousSearchParamsKey.current !== searchParamsKey) {
      setShowMaterials(false);
      previousSearchParamsKey.current = searchParamsKey;
      if (params.useCaseId) {
        trackUsageEvent(params.useCaseId, "filters_applied", {
          materialCodes: selectedMaterials,
          fieldSelections: Object.entries(selectedFieldFilters).map(([fieldId, indices]) => ({ fieldId, indices })),
          selectedFilterCount:
            selectedMaterials.length +
            Object.values(selectedFieldFilters).reduce((sum, values) => sum + values.length, 0),
        });
      }
    }
  }, [params.useCaseId, searchParamsKey, selectedFieldFilters, selectedMaterials]);

  const geolocateControlRef = useRef<TGeolocateControl>(null);

  // ?location=<id> (the chat's "open on map" link): open that location.
  const locationParam = searchParams.get("location");
  const focusedLocation = useRef<string | null>(null);

  // ?highlight=<id>,<id> (from the chat): the locations the chat found, drawn
  // numbered on top of all the others, even if the filters would hide them.
  const highlightParam = searchParams.get("highlight") ?? "";
  const fittedHighlight = useRef<string | null>(null);
  const highlightedFeatures = useMemo(() => {
    if (!geoJson || !highlightParam) return [];
    return highlightParam.split(",").flatMap((id) => {
      // Collection spot ids are numbers, use case location ids strings.
      const feature = geoJson.features.find((f) => String(f.properties?.id) === id);
      return feature?.geometry.type === "Point" ? [feature as GeoJSON.Feature<GeoJSON.Point>] : [];
    });
  }, [geoJson, highlightParam]);

  // Track whether we've issued the first programmatic trigger
  // first camera ease only; skipped when the chat link sets the view
  const initialGeolocate = useRef(!locationParam && !highlightParam);

  const onMapLoad = useCallback(() => {
    const map = mapRef.current!;
    const showPointer = () => {
      map.getCanvas().style.cursor = "pointer";
    };

    const hidePointer = () => {
      map.getCanvas().style.cursor = "";
    };

    const onStyleLoad = () => setStyleLoaded(true);

    map.on("mouseenter", "point", showPointer);
    map.on("mouseleave", "point", hidePointer);
    map.on("mouseenter", "source-areas-fill", showPointer);
    map.on("mouseleave", "source-areas-fill", hidePointer);
    map.on("mouseenter", "source-areas-line", showPointer);
    map.on("mouseleave", "source-areas-line", hidePointer);
    map.on("style.load", onStyleLoad);

    if (resolvedMapSettings.enable_geolocation) {
      geolocateControlRef.current?.trigger();
    }
    setMapLoaded(true);
    if (params.useCaseId) {
      trackUsageEvent(params.useCaseId, "map_view", {
        materialCodes: selectedMaterials,
        fieldSelections: Object.entries(selectedFieldFilters).map(([fieldId, indices]) => ({ fieldId, indices })),
        selectedFilterCount:
          selectedMaterials.length +
          Object.values(selectedFieldFilters).reduce((sum, values) => sum + values.length, 0),
      });
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("map-loaded"));
    }
  }, [params.useCaseId, resolvedMapSettings.enable_geolocation, selectedFieldFilters, selectedMaterials]);

  useEffect(() => {
    if (!mapLoaded || !geoJson || !locationParam || focusedLocation.current === locationParam) return;
    // Collection spot ids are numbers, use case location ids strings.
    const feature = geoJson.features.find((f) => String(f.properties?.id) === locationParam);
    if (!feature || feature.geometry.type !== "Point") return;

    const [longitude, latitude] = feature.geometry.coordinates;
    focusedLocation.current = locationParam;
    setDetails({ feature: feature as unknown as MapboxGeoJSONFeature, longitude, latitude });
    mapRef.current?.easeTo({ center: [longitude, latitude], zoom: 15, duration: 800 });
  }, [geoJson, locationParam, mapLoaded]);

  // Fit the highlighted locations into view (unless one is opened above).
  useEffect(() => {
    if (!mapLoaded || locationParam || highlightedFeatures.length === 0) return;
    if (fittedHighlight.current === highlightParam) return;
    fittedHighlight.current = highlightParam;

    const coordinates = highlightedFeatures.map((f) => f.geometry.coordinates);
    if (coordinates.length === 1) {
      mapRef.current?.easeTo({ center: coordinates[0] as [number, number], zoom: 15, duration: 800 });
      return;
    }
    const lngs = coordinates.map(([lng]) => lng);
    const lats = coordinates.map(([, lat]) => lat);
    mapRef.current?.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      { padding: 80, maxZoom: 15, duration: 800 }
    );
  }, [highlightParam, highlightedFeatures, locationParam, mapLoaded]);

  // Camera: do a single initial ease to user position, then let GeolocateControl own the camera
  const handleGeolocateChange = useCallback((position: GeolocationPosition) => {
    setUserPosition({ lat: position.coords.latitude, lng: position.coords.longitude });
    if (!initialGeolocate.current) return;
    mapRef.current?.easeTo({
      center: [position.coords.longitude, position.coords.latitude],
      zoom: 15,
      duration: 500,
    });
    initialGeolocate.current = false;
  }, []);

  // On unmount, notify TitleBar
  useEffect(() => {
    return () => {
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("map-unloaded"));
      }
    };
  }, []);

  return (
    <Suspense>
      <div className="flex flex-1">
        <Map
          ref={mapRef}
          mapboxAccessToken={process.env.NEXT_PUBLIC_MAPBOX_TOKEN}
          initialViewState={{
            longitude: resolvedMapSettings.initial_center[0],
            latitude: resolvedMapSettings.initial_center[1],
            zoom: resolvedMapSettings.initial_zoom,
          }}
          onLoad={onMapLoad}
          mapStyle={
            mapStyle === "detail"
              ? (process.env.NEXT_PUBLIC_MAPBOX_STYLE_DETAIL as string)
              : (process.env.NEXT_PUBLIC_MAPBOX_STYLE_SATELLITE as string)
          }
          interactiveLayerIds={[
            "point",
            "source-areas-fill",
            "source-areas-line",
            "selected-source-areas-fill",
            "selected-source-areas-line",
          ]}
          onClick={(e) => {
            if (e.features) {
              const feature = e.features[0];
              if (!feature?.properties?.cluster && feature?.geometry) {
                const popupLon = Number(feature.properties?.popup_lon);
                const popupLat = Number(feature.properties?.popup_lat);

                if (feature.geometry.type === "Point") {
                  setDetails({
                    feature,
                    longitude: feature.geometry.coordinates[0],
                    latitude: feature.geometry.coordinates[1],
                  });
                } else if (Number.isFinite(popupLon) && Number.isFinite(popupLat)) {
                  setDetails({
                    feature,
                    longitude: popupLon,
                    latitude: popupLat,
                  });
                }
              }
            }
          }}
          maxBounds={resolvedMapSettings.max_bounds as any}
        >
          {resolvedMapSettings.enable_satellite_toggle && (
            <MapStyleControl
              onToggle={(selected) => {
                // Toggle style and force styleLoaded=false so we know when it finishes
                setStyleLoaded(false);
                setStyle(selected ? "satellite" : "detail");
              }}
              selected={mapStyle === "satellite"}
            />
          )}

          {resolvedMapSettings.enable_geolocation && (
            <GeolocateControl
              ref={geolocateControlRef}
              onGeolocate={handleGeolocateChange}
              // IMPORTANT: do not flip tracking off here; Mapbox emits End on minor interactions
              onTrackUserLocationEnd={() => {
                // keep UI state; let the user decide to turn tracking off explicitly
              }}
              positionOptions={{ enableHighAccuracy: true }}
              position="bottom-right"
              trackUserLocation
              showUserHeading
            />
          )}

          <OnboardingHint mapSettings={resolvedMapSettings} />

          <SelectedMaterialsControl
            amount={
              selectedMaterials.length +
              selectedTypeIds.length +
              Object.values(selectedFieldFilters).reduce((sum, vals) => sum + vals.length, 0)
            }
            onClick={() => setShowMaterials(true)}
          />
          {resolvedMapSettings.enable_navigation_controls && (
            <NavigationControl position="top-right" />
          )}
          {resolvedMapSettings.enable_fullscreen_control && (
            <FullscreenControl position="top-right" />
          )}
          <ScaleControl position="bottom-left" />
          {resolvedMapSettings.enable_search && (
            <GeocoderControl
              mapboxAccessToken={process.env.NEXT_PUBLIC_MAPBOX_TOKEN!}
              position="top-left"
              placeholder={messages.map.searchPlaceholder}
              bbox={resolvedMapSettings.geocoder_bbox}
            />
          )}

          {filteredGeoJson && (
            <>
              {styleLoaded && (
                <>
                  {shapeGeoJson && shapeGeoJson.features.length > 0 && (
                    <Source id="collection_shapes" type="geojson" data={shapeGeoJson}>
                      <Layer {...areaFillLayer} />
                      <Layer {...areaOutlineLayer} />
                    </Source>
                  )}
                  {selectedShapeGeoJson && selectedShapeGeoJson.features.length > 0 && (
                    <Source id="selected_shapes" type="geojson" data={selectedShapeGeoJson}>
                      <Layer {...selectedAreaFillLayer} />
                      <Layer {...selectedAreaOutlineLayer} />
                    </Source>
                  )}
                  {selectedPointGeoJson && selectedPointGeoJson.features.length > 0 && (
                    <Source id="selected_point" type="geojson" data={selectedPointGeoJson}>
                      <Layer {...selectedPointLayer} />
                    </Source>
                  )}
                  <Source
                    id="collection_spots"
                    type="geojson"
                    data={filteredGeoJson}
                    cluster
                    clusterMaxZoom={14}
                    clusterRadius={50}
                  >
                    <Layer {...highlighLayer} />
                    <Layer {...layerStyle} />
                    <Layer {...openStatusLayer} />
                    <Layer {...clusters} />
                    <Layer {...clusterCount} />
                  </Source>
                </>
              )}
              <CollectionPointIcon iconUrl={resolvedMapSettings.marker_icon_url} />
              {highlightedFeatures.map((feature, index) => {
                const [longitude, latitude] = feature.geometry.coordinates;
                return (
                  <Marker
                    key={String(feature.properties?.id)}
                    longitude={longitude}
                    latitude={latitude}
                    anchor="center"
                    offset={BADGE_OFFSET}
                    style={MARKER_STYLE}
                    onClick={(e) => {
                      // Do not let the map's own click handler close it again.
                      e.originalEvent.stopPropagation();
                      setDetails({
                        feature: feature as unknown as MapboxGeoJSONFeature,
                        longitude,
                        latitude,
                      });
                    }}
                  >
                    <div className="cursor-pointer">
                      <NumberedPin number={index + 1} badgeOnly />
                    </div>
                  </Marker>
                );
              })}
              {details && (
                <Popup
                  key={new Date().getTime()}
                  longitude={details.longitude}
                  latitude={details.latitude}
                  onClose={() => setDetails(null)}
                  anchor="bottom"
                  maxWidth="360px"
                  className="[&_.mapboxgl-popup-content]:min-w-52 [&_.mapboxgl-popup-content]:p-0! [&_.mapboxgl-popup-close-button]:hidden"
                >
                  <LocationDetails
                    properties={details.feature.properties as Record<string, unknown> | undefined}
                    latitude={details.latitude}
                    longitude={details.longitude}
                    distanceMeters={
                      userPosition
                        ? distanceMeters(userPosition, { lat: details.latitude, lng: details.longitude })
                        : undefined
                    }
                  />
                </Popup>
              )}
            </>
          )}
        </Map>

        {(!mapLoaded || !geoJson) && (
          <div className="fixed flex inset-0 items-center justify-center flex-col gap-6 text-black">
            <Loader2Icon className="animate-spin" />
            {messages.pageLoading.loadingMapLocations}
          </div>
        )}

        {/* Drawer for selecting materials */}
        <Drawer
          open={showMaterials}
          onOpenChange={(open) => {
            if (open) {
              setPendingResultsHref(currentResultsHref);
              setShowMaterials(true);
              return;
            }

            setShowMaterials(false);
            if (pendingResultsHref !== currentResultsHref) {
              router.push(pendingResultsHref);
            }
          }}
        >
          <DrawerContent>
            <DrawerHeader className="sr-only">
              <DrawerTitle>{messages.materials.pageTitle}</DrawerTitle>
            </DrawerHeader>
            <div className="max-h-[calc(80vh-2rem)] overflow-y-auto pb-4">
              <MaterialsPageContent
                initialSelectedCodes={selectedMaterials}
                initialSelectedFieldValues={selectedFieldFilters}
                initialSelectedTypeIds={selectedTypeIds}
                organizationId={params.organizationId}
                useCaseId={params.useCaseId}
                resultsBasePath={pathname}
                embedded
                onResultsNavigate={() => setShowMaterials(false)}
                onResultsHrefChange={setPendingResultsHref}
              />
            </div>
          </DrawerContent>
        </Drawer>
      </div>
    </Suspense>
  );
}
