import type { TrainingMaterial } from "./context";

// Training materials up to this size are kept in the prompt as-is, since they
// may contain behavioural instructions. Larger ones are only reachable through
// the search_training_materials tool.
const INLINE_TRAINING_MATERIALS_MAX_CHARS = 8000;

const formatTrainingMaterials = (materials: TrainingMaterial[]) =>
  materials
    .map((row) => `=== ${row.filename} ===\n${row.content_text}`)
    .join("\n\n");

export function splitTrainingMaterials(materials: TrainingMaterial[]): {
  trainingContext: string;
  searchableMaterials: TrainingMaterial[];
} {
  const formatted = formatTrainingMaterials(materials);
  return formatted.length <= INLINE_TRAINING_MATERIALS_MAX_CHARS
    ? { trainingContext: formatted, searchableMaterials: [] }
    : { trainingContext: "", searchableMaterials: materials };
}
