import { normalizeMaterialText } from "@/lib/material-translations";
import { tool } from "ai";
import { z } from "zod";
import type { ChatLocation } from "@/types";
import type { MultiSelectField, TrainingMaterial } from "./context";
import type { LocationFinder } from "./location-search";

const CHUNK_MAX_CHARS = 800;
const SEARCH_RESULTS_PER_QUERY = 3;
const SEARCH_RESULT_LIMIT = 6;
// Finnish words inflect heavily ("paristo", "paristot", "paristoja"), so match
// on a short prefix of each query term instead of the whole word.
const TERM_PREFIX_LENGTH = 5;

type Chunk = { filename: string; text: string };

function chunkTrainingMaterials(materials: TrainingMaterial[]): Chunk[] {
  return materials.flatMap((material) => {
    const paragraphs = material.content_text
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);

    const chunks: Chunk[] = [];
    let current = "";
    for (const paragraph of paragraphs) {
      if (current && current.length + paragraph.length > CHUNK_MAX_CHARS) {
        chunks.push({ filename: material.filename, text: current });
        current = "";
      }
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    }
    if (current) chunks.push({ filename: material.filename, text: current });
    return chunks;
  });
}

function searchChunks(chunks: Chunk[], query: string): Chunk[] {
  const terms = normalizeMaterialText(query)
    .split(" ")
    .filter((term) => term.length >= 3)
    .map((term) => term.slice(0, TERM_PREFIX_LENGTH));
  if (terms.length === 0) return [];

  return chunks
    .map((chunk) => {
      const text = normalizeMaterialText(chunk.text);
      const score = terms.filter((term) => text.includes(term)).length;
      return { chunk, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, SEARCH_RESULTS_PER_QUERY)
    .map(({ chunk }) => chunk);
}

// Tools that take everything they need in one call. The agent removes them
// after the first call, so the model cannot browse choices or rephrase
// searches step after step.
export const SINGLE_CALL_TOOLS = [
  "get_choice_info",
  "search_training_materials",
  "find_locations",
  "find_nearest_locations",
];

const describeLocation = (location: ChatLocation) =>
  [
    `id: ${location.id}`,
    `name: ${location.name}`,
    location.typeName && `type: ${location.typeName}`,
    location.address && `address: ${location.address}`,
    location.distanceMeters !== undefined && `distance: ${location.distanceMeters} m`,
  ]
    .filter(Boolean)
    .join(", ");

export function createChatTools({
  multiSelectFields,
  trainingMaterials,
  locationFinder,
  foundLocations,
}: {
  multiSelectFields: MultiSelectField[];
  trainingMaterials: TrainingMaterial[];
  locationFinder: LocationFinder;
  // Every location a tool returned, by id. Only these can be shown to the
  // user, so the model cannot invent a location.
  foundLocations: Map<string, ChatLocation>;
}) {
  const reportLocations = (locations: ChatLocation[]) => {
    locations.forEach((location) => foundLocations.set(location.id, location));
    return locations.length > 0
      ? `Put the ids of the locations to show in locationIds, best first. The user sees them listed with these addresses and distances under your reply, so write one short sentence and do not repeat addresses or distances.\n${locations.map(describeLocation).join("\n")}`
      : "No matching locations found. Tell the user; do not guess a location or address.";
  };

  const chunks = chunkTrainingMaterials(trainingMaterials);
  const hasChoiceInfo = multiSelectFields.some((f) =>
    f.choices.some((choice) => f.choiceInfo[choice]?.trim())
  );

  return {
    ...(hasChoiceInfo && {
      get_choice_info: tool({
        strict: true,
        description:
          "Get the detailed descriptions (e.g. prices, what is accepted, how to prepare) of multi-select field choices. Pass every choice you need in one call: the tool can only be called once per answer. Only choices listed as having details have any.",
        inputSchema: z.object({
          choices: z
            .array(z.string())
            .describe("All choices to look up, exactly as listed in the instructions."),
        }),
        // Unknown choices get a plain answer instead of a thrown error: on an
        // error the model tends to retry the same call over and over.
        execute: async ({ choices }) => {
          const sections = choices.map((choice) => {
            const details = multiSelectFields.flatMap((field) => {
              const matchedChoice = field.choices.find(
                (c) => normalizeMaterialText(c) === normalizeMaterialText(choice)
              );
              const info = matchedChoice && field.choiceInfo[matchedChoice]?.trim();
              return info ? [info] : [];
            });
            return details.length > 0
              ? `"${choice}":\n${details.join("\n")}`
              : `"${choice}": no details exist.`;
          });

          return `Tell the user only what is stated here about these choices, do not add anything.\n\n${sections.join("\n\n")}`;
        },
      }),
    }),
    ...(chunks.length > 0 && {
      search_training_materials: tool({
        strict: true,
        description:
          "Keyword search over the use case's instruction and background materials. Use for questions about rules, accepted items, opening times or anything not covered by the instructions. Pass every search you need in one call: the tool can only be called once per answer.",
        inputSchema: z.object({
          queries: z
            .array(z.string())
            .describe("1-3 searches of a few key words each, in the language of the materials, e.g. 'paristot palautus'."),
        }),
        execute: async ({ queries }) => {
          const results = [...new Set(queries.flatMap((query) => searchChunks(chunks, query)))].slice(
            0,
            SEARCH_RESULT_LIMIT
          );
          if (results.length === 0) return "No matching passages found. Answer without them.";
          return results.map((r) => `[${r.filename}]\n${r.text}`).join("\n\n---\n\n");
        },
      }),
    }),
    find_locations: tool({
      strict: true,
      description:
        "Find specific locations (collection points, shops, stations…) of this service by name or street address, e.g. when the user asks where a named place is or what is on a street. Pass every search in one call: the tool can only be called once per answer.",
      inputSchema: z.object({
        queries: z
          .array(z.string())
          .describe("1-3 searches: a location name or street address, e.g. 'Rinki-ekopiste Kaleva'."),
      }),
      execute: async ({ queries }) => reportLocations(await locationFinder.search(queries)),
    }),
    find_nearest_locations: tool({
      strict: true,
      description:
        "Find the locations nearest to the user, optionally only those offering given field choices or material categories (e.g. the nearest point that accepts batteries). The tool can only be called once per answer.",
      inputSchema: z.object({
        choices: z
          .array(z.string())
          .describe("Field choices or material categories the location must offer, exactly as listed in the instructions. Empty for any location."),
      }),
      execute: async ({ choices }) => {
        const locations = await locationFinder.nearest(choices);
        if (locations === null) {
          return "The user's location is unknown. Set needsUserLocation to true and ask the user to share their location; do not guess.";
        }
        return reportLocations(locations);
      },
    }),
  };
}
