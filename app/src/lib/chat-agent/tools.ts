import { normalizeMaterialText } from "@/lib/material-translations";
import { tool } from "ai";
import { z } from "zod";
import type { MultiSelectField, TrainingMaterial } from "./context";

const CHUNK_MAX_CHARS = 800;
const SEARCH_RESULT_LIMIT = 5;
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
    .slice(0, SEARCH_RESULT_LIMIT)
    .map(({ chunk }) => chunk);
}

export function createChatTools({
  multiSelectFields,
  trainingMaterials,
}: {
  multiSelectFields: MultiSelectField[];
  trainingMaterials: TrainingMaterial[];
}) {
  const chunks = chunkTrainingMaterials(trainingMaterials);
  const hasChoiceInfo = multiSelectFields.some((f) =>
    f.choices.some((choice) => f.choiceInfo[choice]?.trim())
  );

  return {
    ...(hasChoiceInfo && {
      get_choice_info: tool({
        strict: true,
        description:
          "Get the detailed description of a multi-select field choice (e.g. what is accepted, how to prepare it). Only choices listed as having details have any. Call once per choice; the result does not change.",
        inputSchema: z.object({
          fieldId: z.string().describe("Field id exactly as listed in the instructions."),
          choice: z.string().describe("Choice exactly as listed in the instructions."),
        }),
        // Unknown inputs get a plain answer instead of a thrown error: on an
        // error the model tends to retry the same call over and over.
        execute: async ({ fieldId, choice }) => {
          const field = multiSelectFields.find((f) => f.id === fieldId);
          const matchedChoice = field?.choices.find(
            (c) => normalizeMaterialText(c) === normalizeMaterialText(choice)
          );
          const info = matchedChoice && field?.choiceInfo[matchedChoice]?.trim();
          if (!info) {
            return `No details exist for "${choice}". Do not look it up again; answer without them.`;
          }

          return `Details for "${matchedChoice}" (tell the user only what is stated here, do not add anything):\n${info}`;
        },
      }),
    }),
    ...(chunks.length > 0 && {
      search_training_materials: tool({
        strict: true,
        description:
          "Keyword search over the use case's instruction and background materials. Use for questions about rules, accepted items, opening times or anything not covered by the instructions. Query with a few key words in the language of the materials.",
        inputSchema: z.object({
          query: z.string().describe("A few key words, e.g. 'paristot palautus'."),
        }),
        execute: async ({ query }) => {
          const results = searchChunks(chunks, query);
          if (results.length === 0) return "No matching passages found.";
          return results.map((r) => `[${r.filename}]\n${r.text}`).join("\n\n---\n\n");
        },
      }),
    }),
  };
}
