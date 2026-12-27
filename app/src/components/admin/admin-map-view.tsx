"use client";

import { useEffect, useRef, useCallback, useMemo, useState } from "react";
import type { GeoJSONSource } from "mapbox-gl";
import Map, {
  Marker,
  MapRef,
  NavigationControl,
  FullscreenControl,
  Source,
  Layer,
  FillLayer,
  LineLayer,
  CircleLayer,
  SymbolLayer,
} from "react-map-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { cn } from "@/lib/utils";
import { MapPin } from "lucide-react";
import { resolveUseCaseMapSettings } from "@/lib/map-settings";
import { UseCaseMapSettings } from "@/types";
import GeocoderControl from "@/components/geocoder-control";
import { MapStyleControl } from "@/components/map-style-control";
import { Button } from "@/components/ui/button";
import { useLocale, useMessages } from "@/i18n/locale-provider";
import { toast } from "sonner";

export interface LocationMarker {
  id: string;
  name: string;
  longitude: number;
  latitude: number;
}

export interface AdminMapViewProps {
  locations: LocationMarker[];
  geoJson?: GeoJSON.FeatureCollection<GeoJSON.Geometry> | null;
  mapSettings?: UseCaseMapSettings | null;
  selectedId?: string | null;
  onMarkerClick?: (id: string) => void;
  addMode?: boolean;
  onMapClick?: (lngLat: { longitude: number; latitude: number }) => void;
  ghostMarker?: { longitude: number; latitude: number };
  draftMarker?: { longitude: number; latitude: number };
  /** When set, map is in polygon-draw mode: clicks add nodes to polygonNodes */
  polygonNodes?: [number, number][];
  onPolygonNodeAdd?: (lngLat: [number, number]) => void;
  /** Completed polygon parts (MultiPolygon rings) */
  polygonParts?: [number, number][][];
  className?: string;
}

const adminLocationClusters: CircleLayer = {
  id: "admin-location-clusters",
  type: "circle",
  source: "admin-location-points",
  filter: ["has", "point_count"],
  paint: {
    "circle-color": ["step", ["get", "point_count"], "#f28cb1", 100, "#f1f075", 750, "#51bbd6"],
    "circle-radius": ["step", ["get", "point_count"], 20, 100, 30, 750, 40],
    "circle-stroke-width": 2,
    "circle-stroke-color": "#ffffff",
  },
};

const adminClusterCount: SymbolLayer = {
  id: "admin-cluster-count",
  type: "symbol",
  source: "admin-location-points",
  filter: ["has", "point_count"],
  layout: {
    "text-field": ["get", "point_count_abbreviated"],
    "text-size": 12,
  },
  paint: { "text-color": "#1f2937" },
};

const adminUnclusteredPoints: CircleLayer = {
  id: "admin-unclustered-points",
  type: "circle",
  source: "admin-location-points",
  filter: ["!has", "point_count"],
  paint: {
    "circle-color": "#0f766e",
    "circle-radius": 6,
    "circle-stroke-width": 2,
    "circle-stroke-color": "#ffffff",
  },
};

const areaFillLayer: FillLayer = {
  id: "admin-source-areas-fill",
  type: "fill",
  source: "admin-collection-shapes",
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
  id: "admin-source-areas-line",
  type: "line",
  source: "admin-collection-shapes",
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

const shapeInteractionLayer: LineLayer = {
  id: "admin-source-shapes-hitbox",
  type: "line",
  source: "admin-collection-shapes",
  filter: [
    "any",
    ["==", ["geometry-type"], "Polygon"],
    ["==", ["geometry-type"], "MultiPolygon"],
    ["==", ["geometry-type"], "LineString"],
    ["==", ["geometry-type"], "MultiLineString"],
  ],
  paint: {
    "line-color": "#000000",
    "line-width": 16,
    "line-opacity": 0,
  },
};

const selectedAreaFillLayer: FillLayer = {
  id: "admin-selected-source-area-fill",
  type: "fill",
  source: "admin-collection-shapes",
  filter: [
    "any",
    ["==", ["geometry-type"], "Polygon"],
    ["==", ["geometry-type"], "MultiPolygon"],
  ],
  paint: {
    "fill-color": "#facc15",
    "fill-opacity": 0.42,
  },
};

const selectedPolygonOutlineLayer: LineLayer = {
  id: "admin-selected-source-polygon-line",
  type: "line",
  source: "admin-collection-shapes",
  filter: [
    "any",
    ["==", ["geometry-type"], "Polygon"],
    ["==", ["geometry-type"], "MultiPolygon"],
  ],
  paint: {
    "line-color": "#f59e0b",
    "line-width": 5,
    "line-opacity": 1,
  },
};

const selectedLineHighlightLayer: LineLayer = {
  id: "admin-selected-source-line",
  type: "line",
  source: "admin-selected-shapes",
  filter: [
    "any",
    ["==", ["geometry-type"], "LineString"],
    ["==", ["geometry-type"], "MultiLineString"],
  ],
  paint: {
    "line-color": "#f59e0b",
    "line-width": 7,
    "line-opacity": 1,
  },
};

function buildShapeCollection(
  geoJson: GeoJSON.FeatureCollection<GeoJSON.Geometry>
): GeoJSON.FeatureCollection<GeoJSON.Geometry> {
  return {
    type: "FeatureCollection",
    features: geoJson.features.flatMap((feature) => {
      const sourceGeometry = (feature.properties as Record<string, unknown> | undefined)
        ?.source_geometry as GeoJSON.Geometry | undefined;

      if (!sourceGeometry || sourceGeometry.type === "Point") {
        return [];
      }

      return [{
        type: "Feature" as const,
        geometry: sourceGeometry,
        properties: {
          id: feature.properties?.id,
          name: feature.properties?.name,
        },
      }];
    }),
  };
}

function buildSelectedShapeCollection(
  geoJson: GeoJSON.FeatureCollection<GeoJSON.Geometry>,
  selectedId: string | null | undefined
): GeoJSON.FeatureCollection<GeoJSON.Geometry> | null {
  if (!selectedId) return null;

  const selectedFeatures = buildShapeCollection(geoJson).features.filter(
    (feature) => feature.properties?.id === selectedId
  );

  if (selectedFeatures.length === 0) return null;

  return {
    type: "FeatureCollection",
    features: selectedFeatures,
  };
}

export const AdminMapView = ({
  locations,
  geoJson,
  mapSettings,
  selectedId,
  onMarkerClick,
  addMode,
  onMapClick,
  ghostMarker,
  draftMarker,
  polygonNodes,
  onPolygonNodeAdd,
  polygonParts,
  className,
}: AdminMapViewProps) => {
  const messages = useMessages();
  const { locale } = useLocale();
  const mapRef = useRef<MapRef>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [satellite, setSatellite] = useState(false);
  const locationsRef = useRef(locations);
  locationsRef.current = locations;
  const prevSelectedId = useRef<string | null | undefined>(null);
  const prevDraftMarker = useRef<{ longitude: number; latitude: number } | undefined>(undefined);
  const hasAutoFitRef = useRef(false);
  const shapeGeoJson = geoJson ? buildShapeCollection(geoJson) : null;
  const selectedShapeGeoJson = geoJson
    ? buildSelectedShapeCollection(geoJson, selectedId)
    : null;
  const locationPoints = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(() => ({
    type: "FeatureCollection",
    features: locations.flatMap((location) => {
      if (!Number.isFinite(location.longitude) || !Number.isFinite(location.latitude)) return [];
      return [{
        type: "Feature" as const,
        geometry: {
          type: "Point" as const,
          coordinates: [location.longitude, location.latitude] as [number, number],
        },
        properties: { id: location.id, name: location.name },
      }];
    }),
  }), [locations]);
  const selectedLocation = selectedId
    ? locations.find((location) => location.id === selectedId)
    : undefined;
  const resolvedMapSettings = resolveUseCaseMapSettings(mapSettings);

  // Build a GeoJSON FeatureCollection for the in-progress polygon draw.
  // When >= 3 nodes: render a closed polygon outline + semi-transparent fill.
  // When 2 nodes: render an open line.
  // Always render node circles.
  const polygonDrawGeoJson: GeoJSON.FeatureCollection<GeoJSON.Geometry> | null =
    polygonNodes && polygonNodes.length >= 2
      ? {
          type: "FeatureCollection",
          features: [
            polygonNodes.length >= 3
              ? {
                  // Closed ring: append first node to close visually
                  type: "Feature" as const,
                  geometry: {
                    type: "Polygon" as const,
                    coordinates: [[...polygonNodes, polygonNodes[0]]],
                  },
                  properties: {},
                }
              : {
                  type: "Feature" as const,
                  geometry: {
                    type: "LineString" as const,
                    coordinates: polygonNodes,
                  },
                  properties: {},
                },
            ...polygonNodes.map((coord) => ({
              type: "Feature" as const,
              geometry: { type: "Point" as const, coordinates: coord },
              properties: {},
            })),
          ],
        }
      : polygonNodes && polygonNodes.length === 1
      ? {
          type: "FeatureCollection",
          features: [
            {
              type: "Feature" as const,
              geometry: { type: "Point" as const, coordinates: polygonNodes[0] },
              properties: {},
            },
          ],
        }
      : null;

  // Color palette for polygon parts
  const partColors = [
    "#f59e0b", // amber
    "#fbbf24", // yellow
    "#10b981", // emerald
    "#06b6d4", // cyan
    "#8b5cf6", // violet
    "#ec4899", // pink
  ];

  // Build GeoJSON for completed polygon parts
  const polygonPartsGeoJson: GeoJSON.FeatureCollection<GeoJSON.Geometry> | null =
    polygonParts && polygonParts.length > 0
      ? {
          type: "FeatureCollection",
          features: polygonParts.map((ring, idx) => ({
            type: "Feature" as const,
            geometry: {
              type: "Polygon" as const,
              coordinates: [[...ring, ring[0]]],
            },
            properties: { color: partColors[idx % partColors.length] },
          })),
        }
      : null;

  const [hoveringFeature, setHoveringFeature] = useState(false);
  const cursor = addMode || polygonNodes
    ? "crosshair"
    : hoveringFeature
    ? "pointer"
    : undefined;

  // Mapbox only tracks window resizes, so follow container size changes
  // (e.g. the edit panel sliding open/closed) to keep the canvas full width
  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => mapRef.current?.resize());
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // Fly to selected location only when selectedId actually changes
  useEffect(() => {
    if (!selectedId || !mapRef.current || !mapLoaded) return;
    if (selectedId === prevSelectedId.current) return;
    prevSelectedId.current = selectedId;

    const location = locationsRef.current.find((l) => l.id === selectedId);
    if (location) {
      mapRef.current.flyTo({
        center: [location.longitude, location.latitude],
        zoom: 14,
        duration: 500,
      });
    }
  }, [selectedId, mapLoaded]);

  // Fly to draft marker only on first placement
  useEffect(() => {
    if (!draftMarker || !mapRef.current) return;
    if (prevDraftMarker.current) { prevDraftMarker.current = draftMarker; return; }
    prevDraftMarker.current = draftMarker;
    mapRef.current.flyTo({
      center: [draftMarker.longitude, draftMarker.latitude],
      zoom: 15,
      duration: 400,
    });
  }, [draftMarker]);

  const fitToLocations = useCallback(() => {
    const map = mapRef.current?.getMap();
    if (!map) return;

    const points = locationsRef.current
      .map((l) => [l.longitude, l.latitude] as const)
      .filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat));

    if (points.length === 0) return;

    let minLng = points[0][0];
    let maxLng = points[0][0];
    let minLat = points[0][1];
    let maxLat = points[0][1];
    for (const [lng, lat] of points) {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }

    if (points.length === 1) {
      mapRef.current?.flyTo({
        center: [points[0][0], points[0][1]],
        zoom: 14,
        duration: 500,
      });
      return;
    }

    map.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      {
        padding: 60,
        duration: 500,
        maxZoom: 16,
      }
    );
  }, []);

  useEffect(() => {
    if (!mapLoaded || selectedId || hasAutoFitRef.current || locations.length === 0) return;
    hasAutoFitRef.current = true;
    fitToLocations();
  }, [locations, selectedId, mapLoaded, fitToLocations]);

  const handleMarkerClick = useCallback(
    (id: string) => {
      onMarkerClick?.(id);
    },
    [onMarkerClick]
  );

  return (
    <div ref={containerRef} className={cn("relative h-full w-full", className)}>
      <Map
        ref={mapRef}
        mapboxAccessToken={process.env.NEXT_PUBLIC_MAPBOX_TOKEN}
        initialViewState={{
          longitude: resolvedMapSettings.initial_center[0],
          latitude: resolvedMapSettings.initial_center[1],
          zoom: resolvedMapSettings.initial_zoom,
        }}
        mapStyle={satellite
          ? process.env.NEXT_PUBLIC_MAPBOX_STYLE_SATELLITE
          : process.env.NEXT_PUBLIC_MAPBOX_STYLE_DETAIL}
        interactiveLayerIds={[
          "admin-location-clusters",
          "admin-unclustered-points",
          "admin-source-shapes-hitbox",
          "admin-source-areas-fill",
          "admin-source-areas-line",
          "admin-selected-source-area-fill",
          "admin-selected-source-polygon-line",
          "admin-selected-source-line",
        ]}
        cursor={cursor}
        onMouseEnter={() => setHoveringFeature(true)}
        onMouseLeave={() => setHoveringFeature(false)}
        onLoad={() => setMapLoaded(true)}
        maxBounds={resolvedMapSettings.max_bounds}
        onClick={(e) => {
          // Polygon draw mode: add a node
          if (polygonNodes !== undefined) {
            onPolygonNodeAdd?.([e.lngLat.lng, e.lngLat.lat]);
            return;
          }

          const clickedCluster = !addMode && e.features?.find(
            (feature) => feature.layer?.id === "admin-location-clusters"
          );
          if (clickedCluster) {
            const clusterId = Number(clickedCluster.properties?.cluster_id);
            const source = mapRef.current?.getMap().getSource("admin-location-points") as GeoJSONSource | undefined;
            source?.getClusterExpansionZoom(clusterId, (error, zoom) => {
              if (error || zoom == null) return;
              mapRef.current?.easeTo({
                center: [e.lngLat.lng, e.lngLat.lat],
                zoom,
                duration: 350,
              });
            });
            return;
          }

          const clickedPoint = !addMode && e.features?.find(
            (feature) => feature.layer?.id === "admin-unclustered-points"
          );
          if (clickedPoint && typeof clickedPoint.properties?.id === "string") {
            onMarkerClick?.(clickedPoint.properties.id);
            return;
          }

          const clickedShape = e.features?.find((feature) => {
            const featureId = feature.properties?.id;
            return typeof featureId === "string" && featureId.length > 0;
          });

          if (clickedShape && !addMode) {
            onMarkerClick?.(clickedShape.properties!.id as string);
            return;
          }

          if (!addMode) return;
          onMapClick?.({ longitude: e.lngLat.lng, latitude: e.lngLat.lat });
        }}
        style={{ width: "100%", height: "100%", borderRadius: "0.75rem" }}
      >
        <NavigationControl position="top-right" />
        <FullscreenControl position="top-right" />
        {resolvedMapSettings.enable_search && (
          <GeocoderControl
            mapboxAccessToken={process.env.NEXT_PUBLIC_MAPBOX_TOKEN!}
            position="top-left"
            placeholder={messages.adminLocations.addressSearch}
            language={locale}
            bbox={resolvedMapSettings.geocoder_bbox}
            onError={() => toast.error(messages.adminLocations.addressSearchError)}
          />
        )}
        {resolvedMapSettings.enable_satellite_toggle && (
          <MapStyleControl
            label={messages.map.toggleSatellite}
            selected={satellite}
            onToggle={setSatellite}
          />
        )}

        {locationPoints.features.length > 0 && (
          <Source
            id="admin-location-points"
            type="geojson"
            data={locationPoints}
            cluster
            clusterMaxZoom={14}
            clusterRadius={50}
          >
            <Layer {...adminLocationClusters} />
            <Layer {...adminClusterCount} />
            <Layer {...adminUnclusteredPoints} />
          </Source>
        )}

        {shapeGeoJson && shapeGeoJson.features.length > 0 && (
          <Source id="admin-collection-shapes" type="geojson" data={shapeGeoJson}>
            <Layer {...shapeInteractionLayer} />
            <Layer {...areaFillLayer} />
            <Layer {...areaOutlineLayer} />
          </Source>
        )}

        {selectedShapeGeoJson && selectedShapeGeoJson.features.length > 0 && (
          <Source id="admin-selected-shapes" type="geojson" data={selectedShapeGeoJson}>
            <Layer
              {...selectedAreaFillLayer}
              source="admin-selected-shapes"
            />
            <Layer
              {...selectedPolygonOutlineLayer}
              source="admin-selected-shapes"
            />
            <Layer {...selectedLineHighlightLayer} />
          </Source>
        )}

        {polygonPartsGeoJson && (
          <Source id="admin-polygon-parts" type="geojson" data={polygonPartsGeoJson}>
            {/* Completed polygon parts */}
            <Layer
              id="admin-polygon-parts-fill"
              type="fill"
              source="admin-polygon-parts"
              paint={{
                "fill-color": ["get", "color"],
                "fill-opacity": 0.25,
              }}
            />
            <Layer
              id="admin-polygon-parts-line"
              type="line"
              source="admin-polygon-parts"
              paint={{
                "line-color": ["get", "color"],
                "line-width": 2.5,
              }}
            />
          </Source>
        )}

        {polygonDrawGeoJson && (
          <Source id="admin-polygon-draw" type="geojson" data={polygonDrawGeoJson}>
            {/* Semi-transparent fill when polygon is closed (>= 3 nodes) */}
            <Layer
              id="admin-polygon-draw-fill"
              type="fill"
              source="admin-polygon-draw"
              filter={["==", ["geometry-type"], "Polygon"]}
              paint={{ "fill-color": "#f59e0b", "fill-opacity": 0.15 }}
            />
            {/* Outline for both line (2 nodes) and polygon (>= 3 nodes) */}
            <Layer
              id="admin-polygon-draw-line"
              type="line"
              source="admin-polygon-draw"
              filter={["any", ["==", ["geometry-type"], "LineString"], ["==", ["geometry-type"], "Polygon"]]}
              paint={{ "line-color": "#f59e0b", "line-width": 2, "line-dasharray": [2, 2] }}
            />
            <Layer
              id="admin-polygon-draw-nodes"
              type="circle"
              source="admin-polygon-draw"
              filter={["==", ["geometry-type"], "Point"]}
              paint={{ "circle-radius": 5, "circle-color": "#f59e0b", "circle-stroke-width": 2, "circle-stroke-color": "#fff" }}
            />
          </Source>
        )}

        {draftMarker && (
          <Marker
            longitude={draftMarker.longitude}
            latitude={draftMarker.latitude}
            anchor="bottom"
          >
            <div className="flex items-center justify-center w-8 h-8 rounded-full bg-emerald-500 text-white border-2 border-emerald-600 scale-125 shadow-lg">
              <MapPin className="h-6 w-6" />
            </div>
          </Marker>
        )}

        {ghostMarker && (
          <Marker
            longitude={ghostMarker.longitude}
            latitude={ghostMarker.latitude}
            anchor="bottom"
          >
            <div className="flex items-center justify-center w-8 h-8 rounded-full border-2 border-dashed border-gray-500 bg-gray-300 text-gray-600 opacity-80">
              <MapPin className="h-4 w-4" />
            </div>
          </Marker>
        )}

        {selectedLocation && (
          <Marker
            key={selectedLocation.id}
            longitude={selectedLocation.longitude}
            latitude={selectedLocation.latitude}
            anchor="bottom"
            onClick={(e) => {
              e.originalEvent.stopPropagation();
              handleMarkerClick(selectedLocation.id);
            }}
          >
            <div className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg ring-2 ring-white">
              <MapPin className="h-4 w-4" />
            </div>
          </Marker>
        )}
      </Map>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="absolute bottom-10 left-3 bg-white"
        onClick={fitToLocations}
        disabled={!mapLoaded || locations.length === 0}
      >
        {messages.adminLocations.fitResults}
      </Button>
    </div>
  );
};
