import { cn } from "@/lib/utils";

export const LocationTypeChips = ({
  types,
  isActive,
  onToggle,
  counts,
}: {
  types: { id: string; name: string }[];
  isActive: (typeId: string) => boolean;
  onToggle: (typeId: string) => void;
  // Shown after the name when given, e.g. how many locations the type has
  counts?: Record<string, number>;
}) => (
  <div className="flex flex-wrap gap-2">
    {types.map((type) => {
      const active = isActive(type.id);
      return (
        <button
          key={type.id}
          type="button"
          aria-pressed={active}
          onClick={() => onToggle(type.id)}
          className={cn(
            "inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm transition-colors",
            active
              ? "border-primary bg-primary text-primary-foreground"
              : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
          )}
        >
          {type.name}
          {counts && (
            <span
              className={cn(
                "tabular-nums",
                active ? "text-primary-foreground/70" : "text-muted-foreground"
              )}
            >
              {counts[type.id] ?? 0}
            </span>
          )}
        </button>
      );
    })}
  </div>
);
