"use client";

import { Button } from "@/components/ui/button";
import { useLocale, useMessages } from "@/i18n/locale-provider";
import { formatDistance } from "@/lib/distance";
import { localizeMaterialNameCandidate, localizeMaterials } from "@/lib/material-translations";
import { Material } from "@/types";
import { Copy, MapPinned } from "lucide-react";
import { toast } from "sonner";
import {
  getLocalizedDescription,
  getLocalizedOpeningHours,
  getOpenStatus,
  looksLikeHtml,
  parseFeatureFields,
  parseFeatureMaterials,
} from "./location-feature";

function CopyAddressButton({ address }: { address: string }) {
  const messages = useMessages();

  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(address);
      toast.success(messages.mapPopup.addressCopied);
    } catch {
      toast.error(messages.mapPopup.addressCopyFailed);
    }
  };

  return (
    <Button type="button" variant="ghost" size="sm" onClick={copyAddress}>
      <Copy size={16} />
      {messages.mapPopup.copyAddress}
    </Button>
  );
}

// Details of a location from its feature properties: opening hours,
// materials, description, fields and a Google Maps link. Used in the map
// popup and in the chat's location list (without the header and link).
export default function LocationDetails({
  properties,
  latitude,
  longitude,
  showHeader = true,
  descriptionOpen = false,
  showGoogleMapsLink = true,
  distanceMeters,
}: {
  // Feature properties as the map gets them (values are loosely typed).
  properties: Record<string, any> | undefined;
  latitude: number;
  longitude: number;
  showHeader?: boolean;
  // Show the description as a plain section instead of a collapsed one.
  descriptionOpen?: boolean;
  showGoogleMapsLink?: boolean;
  // From the user's position, when it is known.
  distanceMeters?: number;
}) {
  const { locale } = useLocale();
  const messages = useMessages();
  const addressParts = [
    properties?.address,
    properties?.postal_code,
    properties?.post_office,
  ].map((part: unknown) => typeof part === "string" ? part.trim() : "");
  const address = [
    addressParts[0],
    addressParts.slice(1).filter(Boolean).join(" "),
  ].filter(Boolean).join(", ");

  return (
    <>
                  {(() => {
                    const openingHours = getLocalizedOpeningHours(
                      properties,
                      locale
                    );
                    const description = getLocalizedDescription(
                      properties,
                      locale
                    );
                    const descriptionContent =
                      description &&
                      (looksLikeHtml(description) ? (
                        <div
                          className="text-sm whitespace-pre-line [&_a]:text-blue-600 [&_a]:underline [&_a]:underline-offset-2"
                          dangerouslySetInnerHTML={{ __html: description }}
                        />
                      ) : (
                        <p className="text-sm whitespace-pre-line">{description}</p>
                      ));

                    return (
                      <>
                  {showHeader && (
                  <div className="p-3 border-b">
                    {properties?.object_name && (
                      <p className="text-xs font-medium text-muted-foreground mb-0.5">
                        {properties.object_name}
                      </p>
                    )}
                    <h2 className="text-base font-semibold mb-1">
                      {properties?.name}
                    </h2>
                    {distanceMeters !== undefined && (
                      <p className="text-xs text-muted-foreground mb-2.5">
                        {messages.mapPopup.distanceAway.replace(
                          "{distance}",
                          formatDistance(distanceMeters, locale)
                        )}
                      </p>
                    )}
                    {address && (
                      <div className="flex flex-wrap items-start gap-2 justify-between">
                        <address className="text-sm text-gray-900 not-italic flex flex-col leading-5 ">
                          {properties?.address}
                          <span>
                            {properties?.postal_code}{" "}
                            {properties?.post_office}
                          </span>
                        </address>
                        <CopyAddressButton address={address} />
                      </div>
                    )}
                  </div>
                  )}
                  {openingHours && (
                    <div className="p-3 border-b">
                      <h3 className="text-xs font-medium text-muted-foreground mb-1">
                        {messages.mapPopup.openingHours}
                      </h3>
                      <div
                        dangerouslySetInnerHTML={{
                          __html: openingHours,
                        }}
                      />
                    </div>
                  )}
                  {parseFeatureMaterials(properties?.materials).length > 0 && (
                    <div className="p-3 border-b">
                      <h3 className="text-xs font-medium text-muted-foreground mb-1">
                        {messages.mapPopup.materials}
                      </h3>
                      <ul className="text-sm leading-6 list-disc columns-2">
                        {localizeMaterials(parseFeatureMaterials(properties?.materials), locale)
                          .sort((a: Material, b: Material) =>
                            a.name.localeCompare(b.name, locale)
                          )
                          .map((material: Material) => (
                            <li key={material.code} className="ml-4">
                              {material.name}
                            </li>
                          ))}
                      </ul>
                    </div>
                  )}
                  {description && descriptionOpen && (
                    <div className="p-3 border-b">
                      <h3 className="text-xs font-medium text-muted-foreground mb-1">
                        {messages.mapPopup.additionalDetails}
                      </h3>
                      {descriptionContent}
                    </div>
                  )}
                  {description && !descriptionOpen && (
                    <details className="border-b group">
                      <summary className="list-none cursor-pointer px-3 py-3 text-xs font-medium text-muted-foreground flex items-center justify-between">
                        <span>{messages.mapPopup.additionalDetails}</span>
                        <span className="text-[11px] text-gray-500 group-open:hidden">{messages.mapPopup.showDetails}</span>
                        <span className="text-[11px] text-gray-500 hidden group-open:inline">{messages.mapPopup.hideDetails}</span>
                      </summary>
                      <div className="px-3 pb-3">{descriptionContent}</div>
                    </details>
                  )}
                  {(() => {
                    const ohField = parseFeatureFields(properties?.fields)
                      .find((f) => f.field_type === "opening_hours");
                    if (!ohField || ohField.value.length === 0) return null;
                    const status = getOpenStatus(ohField.value);
                    if (status === null) return null;
                    const cfg = {
                      open: { dot: "bg-green-500", text: "text-green-700", bg: "bg-green-50", label: messages.mapPopup.openNow },
                      closing_soon: { dot: "bg-orange-400", text: "text-orange-700", bg: "bg-orange-50", label: messages.mapPopup.closingSoon },
                      closed: { dot: "bg-gray-400", text: "text-gray-500", bg: "bg-gray-50", label: messages.mapPopup.closed },
                    }[status];
                    return (
                      <div className={`px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 border-b ${cfg.text} ${cfg.bg}`}>
                        <span className={`w-2 h-2 rounded-full shrink-0 ${cfg.dot}`} />
                        {cfg.label}
                      </div>
                    );
                  })()}
                  {parseFeatureFields(properties?.fields)
                    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
                    .filter((field) => field.value.length > 0)
                    .map((field) => (
                      <div key={field.id} className="p-3 border-b">
                        <h3 className="text-xs font-medium text-muted-foreground mb-1">{field.name}</h3>
                        {field.field_type === "multi_select" ? (
                          <ul className="text-sm leading-6 list-disc columns-2">
                            {[...field.value]
                              .sort((a, b) => a.localeCompare(b, locale))
                              .map((v) => (
                                <li key={v} className="ml-4">{localizeMaterialNameCandidate(v, locale)}</li>
                              ))}
                          </ul>
                        ) : field.field_type === "address" ? (
                          <div className="text-sm leading-5">
                            {field.value[0] && <p>{field.value[0]}</p>}
                            {(field.value[1] || field.value[2]) && (
                              <p>
                                {[field.value[1], field.value[2]].filter(Boolean).join(", ")}
                              </p>
                            )}
                            {field.value.slice(0, 3).some((part) => part.trim()) && (
                              <CopyAddressButton address={[
                                field.value[0]?.trim(),
                                field.value.slice(1, 3).map((part) => part.trim()).filter(Boolean).join(" "),
                              ].filter(Boolean).join(", ")} />
                            )}
                          </div>
                        ) : field.field_type === "opening_hours" ? (
                          <div className="text-sm space-y-0.5">
                            {(() => {
                              const DAY_ORDER = ["ma","ti","ke","to","pe","la","su"] as const;
                              const parsed = field.value.reduce<Record<string, string | null>>((acc, raw) => {
                                const parts = raw.split("|");
                                if (parts.length === 2 && parts[1] === "closed") acc[parts[0]] = null;
                                else if (parts.length === 3) acc[parts[0]] = `${parts[1]}–${parts[2]}`;
                                return acc;
                              }, {});
                              return DAY_ORDER.filter((k) => k in parsed).map((k) => (
                                <div key={k} className="flex gap-2">
                                  <span className="w-6 shrink-0 text-muted-foreground">{messages.mapPopup.weekdays[k]}</span>
                                  <span>{parsed[k] ?? messages.mapPopup.closed}</span>
                                </div>
                              ));
                            })()}
                          </div>
                        ) : (
                          <p className="text-sm">{field.value.map((value) => localizeMaterialNameCandidate(value, locale)).join(", ")}</p>
                        )}
                      </div>
                    ))}
                  {showGoogleMapsLink && (
                  <div className="text-center border-t">
                    <Button
                      className="text-[#ff1312] text-sm w-full"
                      variant="ghost"
                      asChild
                    >
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`}
                        target="_blank"
                      >
                        <span>{messages.mapPopup.openInGoogleMaps}</span>
                        <MapPinned className="ml-2" size={18} />
                      </a>
                    </Button>
                  </div>
                  )}
                      </>
                    );
                  })()}
    </>
  );
}
