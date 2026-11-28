import db from "@/services/db";
import { Material } from "@/types";

export type MultiSelectField = {
  id: string;
  name: string;
  typeName: string | null;
  choices: string[];
  choiceInfo: Record<string, string>;
};

export type TrainingMaterial = {
  filename: string;
  content_text: string;
};

export async function loadMaterials(): Promise<Material[]> {
  return db("recycler.materials").orderBy("name");
}

export async function loadMultiSelectFields(useCaseId: string): Promise<MultiSelectField[]> {
  const rows: { id: string; name: string; options: any; type_name: string | null }[] = await db
    .select("f.id", "f.name", "f.options", "o.name as type_name")
    .from("recycler.fields as f")
    .leftJoin("recycler.objects as o", "o.id", "f.object_id")
    .where("f.use_case_id", useCaseId)
    .where("f.field_type", "multi_select")
    .orderByRaw("f.\"order\" ASC NULLS LAST, f.created_at ASC");
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    typeName: r.type_name,
    choices: r.options?.choices ?? [],
    choiceInfo: r.options?.choiceInfo ?? {},
  }));
}

export async function loadUseCaseInfo(
  useCaseId: string
): Promise<{ name: string; description: string } | null> {
  const row = await db
    .select("name", "description")
    .from("recycler.use_cases")
    .where("id", useCaseId)
    .first();
  if (!row) return null;
  const name = (row.name ?? "").trim();
  const description = (row.description ?? "").trim();
  if (!name && !description) return null;
  return { name, description };
}

export async function loadTrainingMaterials(useCaseId: string): Promise<TrainingMaterial[]> {
  return db
    .select("filename", "content_text")
    .from("recycler.use_case_training_materials")
    .where("use_case_id", useCaseId)
    .orderBy("created_at", "asc");
}

export const formatTrainingMaterials = (materials: TrainingMaterial[]) =>
  materials
    .map((row) => `=== ${row.filename} ===\n${row.content_text}`)
    .join("\n\n");
