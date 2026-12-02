import { Locale } from "@/i18n/locale-config";
import {
  getLocalizedMaterialName,
  materialNameMatches,
  normalizeMaterialText,
} from "@/lib/material-translations";
import { ChatLocation, ChatResponse, Material } from "@/types";
import type { MultiSelectField } from "./context";
import { ChatAgentAnswer } from "./schema";

// Maps the agent's name-based answer to the code/index-based selections the
// client expects, merged with the selections the client already had.
export function resolveChatAnswer({
  answer,
  materials,
  multiSelectFields,
  currentSelectedFieldValues,
  foundLocations,
  locale,
}: {
  answer: ChatAgentAnswer;
  materials: Material[];
  multiSelectFields: MultiSelectField[];
  currentSelectedFieldValues: Record<string, number[]>;
  // Locations the tools returned; ids the model gives that are not here are
  // dropped.
  foundLocations: Map<string, ChatLocation>;
  locale: Locale;
}): ChatResponse {
  const preparationTips = answer.preparationTips.map((tip) => {
    const material = materials.find((item) => materialNameMatches(item, tip.materialName));
    return {
      ...tip,
      materialName: material ? getLocalizedMaterialName(material, locale) : tip.materialName,
    };
  });

  const suggestedFieldValues: Record<string, number[]> = Object.fromEntries(
    multiSelectFields.flatMap((field) => {
      const answeredValues = answer.fieldSelections
        .filter((selection) => selection.fieldId === field.id)
        .flatMap((selection) => selection.values);
      const answeredIndices = answeredValues
        .map((value) =>
          field.choices.findIndex(
            (choice) => normalizeMaterialText(choice) === normalizeMaterialText(value)
          )
        )
        .filter((index) => index >= 0);
      const mergedIndices = [
        ...new Set([...(currentSelectedFieldValues[field.id] ?? []), ...answeredIndices]),
      ];

      return mergedIndices.length > 0 ? [[field.id, mergedIndices]] : [];
    })
  );

  const selectedFieldChoices = multiSelectFields.flatMap((field) =>
    (suggestedFieldValues[field.id] ?? []).map((index) => field.choices[index]).filter(Boolean)
  );

  // Materials that are also selected as a field choice are left out, so the
  // same item is not filtered twice on the map.
  const suggestedCodes = materials
    .filter((m) => answer.materialNames.some((name) => materialNameMatches(m, name)))
    .filter((m) => !selectedFieldChoices.some((choice) => materialNameMatches(m, choice)))
    .map((m) => m.code);

  const locations = [...new Set(answer.locationIds)].flatMap((id) => {
    const location = foundLocations.get(id);
    return location ? [location] : [];
  });

  return {
    reply: answer.reply,
    suggestedCodes,
    suggestedFieldValues,
    preparationTips,
    locations,
    needsUserLocation: answer.needsUserLocation,
  };
}
