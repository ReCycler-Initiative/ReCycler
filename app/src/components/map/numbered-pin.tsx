import { MapPin } from "lucide-react";

// Map marker for a location the chat found, numbered like the chat's list.
// On the chat's map preview it is a pin with the number; on the full map,
// where the location already has its own icon, only the number badge (placed
// on the icon's top right corner, see BADGE_OFFSET).
export const NumberedPin = ({ number, badgeOnly = false }: { number: number; badgeOnly?: boolean }) =>
  badgeOnly ? (
    <span className="flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-white bg-black px-1.5 text-xs font-semibold text-white shadow">
      {number}
    </span>
  ) : (
    <div className="flex flex-col items-center">
      <span className="mb-0.5 rounded-full bg-black px-1.5 text-[10px] font-semibold text-white">
        {number}
      </span>
      <MapPin className="h-6 w-6 fill-black text-white" />
    </div>
  );

// Moves the badge from the location's point to the top right corner of its
// map icon (about 42 px: the icon image is scaled by 0.1 on the map).
export const BADGE_OFFSET: [number, number] = [15, -15];

// Mapbox positions markers with its stylesheet (.mapboxgl-marker). Set the
// same inline so they stay on the map even if the stylesheet of a lazily
// loaded map arrives late.
export const MARKER_STYLE = { position: "absolute", top: 0, left: 0 } as const;
