"use client";

import { useLocale, useMessages } from "@/i18n/locale-provider";
import { formatDistance } from "@/lib/format-distance";
import { ChatLocation } from "@/types";
import LocationDetails from "@/components/map/location-details";
import { Button } from "@/components/ui/button";
import { ChevronDown, Map as MapIcon, MapPin } from "lucide-react";
import "mapbox-gl/dist/mapbox-gl.css";
import Link from "next/link";
import { useState } from "react";
import Map, { Marker, NavigationControl } from "react-map-gl";

// Mapbox positions markers with its stylesheet (.mapboxgl-marker). Set the
// same here so they stay on the map even if the stylesheet of this lazily
// loaded component arrives late.
const MARKER_STYLE = { position: "absolute", top: 0, left: 0 } as const;

// Small map and a list of the locations the chat found.
// A list item expands to show the location's details; its button opens the
// location on the full map.
// Loaded with next/dynamic (ssr: false) because mapbox-gl needs the browser.
export default function ChatMapPreview({
  locations,
  userLocation,
  hrefFor,
  onNavigate,
}: {
  locations: ChatLocation[];
  // Shown as a dot and kept in view when the user has shared it.
  userLocation?: { lat: number; lng: number } | null;
  hrefFor: (location: ChatLocation) => string;
  onNavigate?: () => void;
}) {
  const { locale } = useLocale();
  const dictionary = useMessages();
  // The location whose details are open (one at a time).
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // Only for nearest results (they have distances): a name search may be in
  // another town, and fitting the user in would zoom far out.
  const user = locations.some((l) => l.distanceMeters !== undefined) ? userLocation : null;
  const points = user ? [...locations, user] : locations;
  const lngs = points.map((p) => p.lng);
  const lats = points.map((p) => p.lat);
  const single = points.length === 1;
  const initialViewState = single
    ? { longitude: lngs[0], latitude: lats[0], zoom: 14 }
    : {
        bounds: [
          [Math.min(...lngs), Math.min(...lats)],
          [Math.max(...lngs), Math.max(...lats)],
        ] as [[number, number], [number, number]],
        fitBoundsOptions: { padding: 40, maxZoom: 15 },
      };

  return (
    <div className="overflow-hidden rounded-md border border-gray-200 bg-white">
      <div className="h-40">
        <Map
          // Remount when the points change so the view fits them again.
          key={points.map((p) => `${p.lat},${p.lng}`).join(";")}
          mapboxAccessToken={process.env.NEXT_PUBLIC_MAPBOX_TOKEN}
          mapStyle={process.env.NEXT_PUBLIC_MAPBOX_STYLE_DETAIL}
          initialViewState={initialViewState}
          // Pan and zoom, but leave the mouse wheel to scroll the page and
          // skip rotation and pitch, which only confuse on a small map.
          scrollZoom={false}
          dragRotate={false}
          touchPitch={false}
          pitchWithRotate={false}
          attributionControl={false}
        >
          <NavigationControl position="top-right" showCompass={false} />
          {locations.map((location, index) => (
            <Marker
              key={location.id}
              longitude={location.lng}
              latitude={location.lat}
              anchor="bottom"
              style={MARKER_STYLE}
            >
              <div className="flex flex-col items-center">
                <span className="mb-0.5 rounded-full bg-black px-1.5 text-[10px] font-semibold text-white">
                  {index + 1}
                </span>
                <MapPin className="h-6 w-6 fill-black text-white" />
              </div>
            </Marker>
          ))}
          {user && (
            <Marker longitude={user.lng} latitude={user.lat} anchor="center" style={MARKER_STYLE}>
              <span
                aria-label={dictionary.materials.yourLocation}
                title={dictionary.materials.yourLocation}
                className="block h-3.5 w-3.5 rounded-full border-2 border-white bg-blue-600 shadow-[0_0_0_6px_rgba(37,99,235,0.2)]"
              />
            </Marker>
          )}
        </Map>
      </div>
      <ul className="divide-y divide-gray-100 border-t border-gray-200">
        {locations.map((location, index) => {
          const expanded = expandedId === location.id;
          const detailsId = `chat-location-details-${location.id}`;
          return (
            <li key={location.id}>
              <div className="flex items-center gap-1 pr-2">
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={detailsId}
                  onClick={() => setExpandedId(expanded ? null : location.id)}
                  className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-gray-50"
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-black text-[10px] font-semibold text-white">
                    {index + 1}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium text-gray-900">{location.name}</span>
                    {(location.address ?? location.typeName) && (
                      <span className="truncate text-xs text-gray-500">
                        {location.address ?? location.typeName}
                      </span>
                    )}
                  </span>
                  {location.distanceMeters !== undefined && (
                    <span className="shrink-0 text-xs text-gray-500">
                      {formatDistance(location.distanceMeters, locale)}
                    </span>
                  )}
                </button>
                <Button asChild variant="outline" size="sm" className="shrink-0">
                  <Link href={hrefFor(location)} onClick={onNavigate} className="no-underline">
                    <MapIcon className="mr-1 h-3.5 w-3.5" />
                    {dictionary.materials.showOnMap}
                  </Link>
                </Button>
                {/* Mouse shortcut for the same toggle; keyboard and screen
                    reader users use the row button above. */}
                <button
                  type="button"
                  tabIndex={-1}
                  aria-hidden
                  onClick={() => setExpandedId(expanded ? null : location.id)}
                  className="shrink-0 rounded p-1.5 text-gray-400 hover:bg-gray-100"
                >
                  <ChevronDown
                    className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`}
                  />
                </button>
              </div>
              {expanded && (
                <div id={detailsId} className="border-t border-gray-100 bg-gray-50/50">
                  <LocationDetails
                    properties={location.properties}
                    latitude={location.lat}
                    longitude={location.lng}
                    showHeader={false}
                    descriptionOpen
                    showGoogleMapsLink={false}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
