"use client";

import { useLocale } from "@/i18n/locale-provider";
import { formatDistance } from "@/lib/format-distance";
import { ChatLocation } from "@/types";
import { ChevronRight, MapPin } from "lucide-react";
import "mapbox-gl/dist/mapbox-gl.css";
import Link from "next/link";
import Map, { Marker } from "react-map-gl";

// Non-interactive map preview and a list of the locations the chat found.
// Each list item opens that location on the full map.
// Loaded with next/dynamic (ssr: false) because mapbox-gl needs the browser.
export default function ChatMapPreview({
  locations,
  hrefFor,
  onNavigate,
}: {
  locations: ChatLocation[];
  hrefFor: (location: ChatLocation) => string;
  onNavigate?: () => void;
}) {
  const { locale } = useLocale();
  const lngs = locations.map((l) => l.lng);
  const lats = locations.map((l) => l.lat);
  const single = locations.length === 1;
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
          // Remount when the locations change so the view fits them again.
          key={locations.map((l) => l.id).join(",")}
          mapboxAccessToken={process.env.NEXT_PUBLIC_MAPBOX_TOKEN}
          mapStyle={process.env.NEXT_PUBLIC_MAPBOX_STYLE_DETAIL}
          initialViewState={initialViewState}
          interactive={false}
          attributionControl={false}
        >
          {locations.map((location, index) => (
            <Marker key={location.id} longitude={location.lng} latitude={location.lat} anchor="bottom">
              <div className="flex flex-col items-center">
                <span className="mb-0.5 rounded-full bg-black px-1.5 text-[10px] font-semibold text-white">
                  {index + 1}
                </span>
                <MapPin className="h-6 w-6 fill-black text-white" />
              </div>
            </Marker>
          ))}
        </Map>
      </div>
      <ul className="divide-y divide-gray-100 border-t border-gray-200">
        {locations.map((location, index) => (
          <li key={location.id}>
            <Link
              href={hrefFor(location)}
              onClick={onNavigate}
              className="flex items-center gap-3 px-3 py-2.5 text-sm no-underline hover:bg-gray-50"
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
              <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
