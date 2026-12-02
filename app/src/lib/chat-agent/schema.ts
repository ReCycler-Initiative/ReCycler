import { z } from "zod";

// Final answer of the chat agent. OpenAI structured outputs require every
// property to be present, so "empty" is expressed with empty arrays.
export const ChatAgentAnswer = z.object({
  reply: z
    .string()
    .describe("Friendly, short (1-3 sentences) conversational reply to the user."),
  materialNames: z
    .array(z.string())
    .describe(
      "All material category names the user has mentioned during the whole conversation, exactly as listed in the instructions. Cumulative: remove a category only if the user says it no longer applies."
    ),
  fieldSelections: z
    .array(
      z.object({
        fieldId: z.string().describe("Field id exactly as listed in the instructions."),
        values: z.array(z.string()).describe("Selected choices exactly as listed."),
      })
    )
    .describe("Cumulative multi-select field selections. Empty array if none."),
  preparationTips: z
    .array(
      z.object({
        materialName: z
          .string()
          .describe("Material category or field choice EXACTLY as listed in the instructions."),
        tip: z.string().describe("One sentence on how to prepare this item for recycling."),
      })
    )
    .describe("One tip per entry in materialNames, plus selected choices that have details."),
  locationIds: z
    .array(z.string())
    .describe(
      "Ids of the locations mentioned in the reply, as returned by find_locations or find_nearest_locations. Empty array if none."
    ),
  needsUserLocation: z
    .boolean()
    .describe("True only when find_nearest_locations reported that the user's location is unknown."),
});

export type ChatAgentAnswer = z.infer<typeof ChatAgentAnswer>;
