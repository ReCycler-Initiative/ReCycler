"use client";

import { MARKER_STYLE } from "@/components/map/numbered-pin";
import { MapPin } from "lucide-react";
import "mapbox-gl/dist/mapbox-gl.css";
import Map, { Marker, NavigationControl } from "react-map-gl";

// Small map with one location's pin, e.g. for a deleted location's details.
// Load with next/dynamic (ssr: false) because mapbox-gl needs the browser.
export default function LocationPointMap({
  longitude,
  latitude,
}: {
  longitude: number;
  latitude: number;
}) {
  return (
    <Map
      key={`${longitude},${latitude}`}
      mapboxAccessToken={process.env.NEXT_PUBLIC_MAPBOX_TOKEN}
      mapStyle={process.env.NEXT_PUBLIC_MAPBOX_STYLE_DETAIL}
      initialViewState={{ longitude, latitude, zoom: 14 }}
      // Pan and zoom, but leave the mouse wheel to scroll the page
      scrollZoom={false}
      dragRotate={false}
      touchPitch={false}
      pitchWithRotate={false}
      attributionControl={false}
    >
      <NavigationControl position="top-right" showCompass={false} />
      <Marker
        longitude={longitude}
        latitude={latitude}
        anchor="bottom"
        style={MARKER_STYLE}
      >
        <MapPin className="h-7 w-7 fill-black text-white" />
      </Marker>
    </Map>
  );
}
