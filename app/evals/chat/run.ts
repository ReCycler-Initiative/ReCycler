import { config } from "dotenv";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_MODEL_ID, runChatAgent, type ChatAgentTrace } from "../../src/lib/chat-agent/agent";
import { buildMessages, isOpeningGreeting } from "../../src/lib/chat-agent/messages";
import { buildInstructions } from "../../src/lib/chat-agent/prompt";
import { resolveChatAnswer } from "../../src/lib/chat-agent/resolve";
import { createChatTools } from "../../src/lib/chat-agent/tools";
import type { MultiSelectField } from "../../src/lib/chat-agent/context";
import { splitTrainingMaterials } from "../../src/lib/chat-agent/training";
import { getLocalizedMaterialName, normalizeMaterialText } from "../../src/lib/material-translations";
import type { ChatLocation, ChatResponse } from "../../src/types";
import { cases, type EvalCase } from "./cases";
import { createFixtureLocationFinder, materials, useCases } from "./fixtures";
import { judgeGroundedness, JUDGE_MODEL_ID } from "./judge";

config({ quiet: true });

const RESULTS_DIR = path.join(__dirname, "results");
const CONCURRENCY = 4;

type RunResult = {
  pass: boolean;
  failures: string[];
  selected: string[];
  recall: number | null;
  precision: number | null;
  grounded: boolean | null;
  groundedReason?: string;
  toolCalls: string[];
  locations: string[];
  steps: number;
  tokens: number;
  ms: number;
  forcedFinal: boolean;
  reply: string;
  error?: string;
};

type CaseSummary = {
  id: string;
  knownFailure?: string;
  passRate: number;
  recall: number | null;
  precision: number | null;
  groundedRate: number | null;
  avgSteps: number;
  avgTokens: number;
  avgMs: number;
  forcedFinal: number;
  failures: string[];
  runs: RunResult[];
};

function parseArgs() {
  const args = process.argv.slice(2);
  const value = (flag: string) => {
    const index = args.indexOf(flag);
    return index >= 0 ? args[index + 1] : undefined;
  };
  return {
    caseId: value("--case"),
    model: value("--model") ?? DEFAULT_MODEL_ID,
    repeat: Number(value("--repeat") ?? 3),
    compare: value("--compare"),
  };
}

const norm = normalizeMaterialText;

// Selections as Finnish names, whether they came back as material codes or
// field choice indices.
function selectedNames(response: ChatResponse, multiSelectFields: MultiSelectField[]): string[] {
  const fromCodes = materials
    .filter((m) => response.suggestedCodes.includes(m.code))
    .map((m) => getLocalizedMaterialName(m, "fi"));
  const fromFields = multiSelectFields.flatMap((f) =>
    (response.suggestedFieldValues[f.id] ?? []).map((index) => f.choices[index]).filter(Boolean)
  );
  return [...new Set([...fromCodes, ...fromFields])];
}

// Current selections are given as choice names; map each to the field that has it.
function toFieldValues(
  choices: string[],
  multiSelectFields: MultiSelectField[]
): Record<string, number[]> {
  const values: Record<string, number[]> = {};
  for (const choice of choices) {
    const f = multiSelectFields.find((item) => item.choices.includes(choice));
    if (!f) throw new Error(`No field has the choice "${choice}"`);
    values[f.id] = [...(values[f.id] ?? []), f.choices.indexOf(choice)];
  }
  return values;
}

async function runCase(evalCase: EvalCase, model: string): Promise<RunResult> {
  const started = Date.now();
  const { useCaseInfo, multiSelectFields, trainingMaterials, locations } =
    useCases[evalCase.useCase ?? "recycling"];
  const { trainingContext, searchableMaterials } = splitTrainingMaterials(trainingMaterials);
  const currentSelectedFieldValues = toFieldValues(evalCase.currentSelections ?? [], multiSelectFields);

  let response: ChatResponse;
  let trace: ChatAgentTrace;
  try {
    const foundLocations = new Map<string, ChatLocation>();
    const tools = createChatTools({
      multiSelectFields,
      trainingMaterials: searchableMaterials,
      locationFinder: createFixtureLocationFinder(locations, evalCase.userLocation),
      foundLocations,
    });
    const result = await runChatAgent({
      instructions: buildInstructions({
        locale: evalCase.locale,
        materials,
        useCaseInfo,
        multiSelectFields,
        trainingContext,
        currentSelectedCodes: [],
        currentSelectedFieldValues,
        hasTrainingSearch: "search_training_materials" in tools,
      }),
      messages: buildMessages({
        history: evalCase.history ?? [],
        message: evalCase.message,
        locale: evalCase.locale,
      }),
      tools: isOpeningGreeting({ history: evalCase.history ?? [], message: evalCase.message }) ? {} : tools,
      modelId: model,
      log: false,
    });
    trace = result.trace;
    response = resolveChatAnswer({
      answer: result.answer,
      materials,
      multiSelectFields,
      currentSelectedFieldValues,
      foundLocations,
      locale: evalCase.locale,
    });
  } catch (err) {
    return {
      pass: false,
      failures: ["error"],
      selected: [],
      recall: null,
      precision: null,
      grounded: null,
      toolCalls: [],
      locations: [],
      steps: 0,
      tokens: 0,
      ms: Date.now() - started,
      forcedFinal: false,
      reply: "",
      error: err instanceof Error ? err.message : String(err),
    };
  }

  const { expect } = evalCase;
  const selected = selectedNames(response, multiSelectFields);
  const selectedNorm = selected.map(norm);
  const toolCalls = trace.steps.flatMap((step) => step.toolCalls.map((call) => call.tool));
  const failures: string[] = [];

  const expected = (expect.selected ?? []).map((e) => (Array.isArray(e) ? e : [e]).map(norm));
  const missing = expected.filter((alternatives) => !alternatives.some((a) => selectedNorm.includes(a)));
  missing.forEach((alternatives) => failures.push(`missing ${alternatives.join("|")}`));

  (expect.notSelected ?? [])
    .filter((name) => selectedNorm.includes(norm(name)))
    .forEach((name) => failures.push(`unexpected ${name}`));

  if (expect.noSelections && selected.length > 0) failures.push(`selected ${selected.join(", ")}`);

  const locationNames = response.locations.map((l) => l.name);
  (expect.locations ?? [])
    .filter((name) => !locationNames.includes(name))
    .forEach((name) => failures.push(`no location ${name}`));
  if (expect.noLocations && locationNames.length > 0) {
    failures.push(`locations ${locationNames.join(", ")}`);
  }
  if (expect.needsUserLocation !== undefined && response.needsUserLocation !== expect.needsUserLocation) {
    failures.push(`needsUserLocation ${response.needsUserLocation}`);
  }

  (expect.mustCallTool ?? [])
    .filter((tool) => !toolCalls.includes(tool))
    .forEach((tool) => failures.push(`no ${tool}`));
  (expect.mustNotCallTool ?? [])
    .filter((tool) => toolCalls.includes(tool))
    .forEach((tool) => failures.push(`called ${tool}`));

  let grounded: boolean | null = null;
  let groundedReason: string | undefined;
  if (expect.grounded) {
    const verdict = await judgeGroundedness({
      message: evalCase.message,
      response,
      trace,
      inlineContext: trainingContext,
    });
    grounded = verdict.grounded;
    groundedReason = verdict.reason;
    if (!grounded) failures.push("ungrounded");
  }

  const expectedAll = expected.flat();
  const relevant = selectedNorm.filter((name) => expectedAll.includes(name));

  return {
    pass: failures.length === 0,
    failures,
    selected,
    recall: expected.length > 0 ? (expected.length - missing.length) / expected.length : null,
    precision: expected.length > 0 && selected.length > 0 ? relevant.length / selected.length : null,
    grounded,
    groundedReason,
    toolCalls,
    steps: trace.steps.length,
    tokens: (trace.inputTokens ?? 0) + (trace.outputTokens ?? 0),
    ms: Date.now() - started,
    forcedFinal: trace.forcedFinal,
    locations: locationNames,
    reply: response.reply,
  };
}

async function runPool<T>(tasks: (() => Promise<T>)[], limit: number): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const index = next++;
      results[index] = await tasks[index]();
      process.stdout.write(".");
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  process.stdout.write("\n");
  return results;
}

const mean = (values: number[]) =>
  values.length > 0 ? values.reduce((sum, v) => sum + v, 0) / values.length : 0;
const meanOrNull = (values: (number | null)[]) => {
  const present = values.filter((v): v is number => v !== null);
  return present.length > 0 ? mean(present) : null;
};

function summarize(evalCase: EvalCase, runs: RunResult[]): CaseSummary {
  const grounded = runs.map((r) => (r.grounded === null ? null : r.grounded ? 1 : 0));
  return {
    id: evalCase.id,
    knownFailure: evalCase.knownFailure,
    passRate: mean(runs.map((r) => (r.pass ? 1 : 0))),
    recall: meanOrNull(runs.map((r) => r.recall)),
    precision: meanOrNull(runs.map((r) => r.precision)),
    groundedRate: meanOrNull(grounded),
    avgSteps: mean(runs.map((r) => r.steps)),
    avgTokens: mean(runs.map((r) => r.tokens)),
    avgMs: mean(runs.map((r) => r.ms)),
    forcedFinal: runs.filter((r) => r.forcedFinal).length,
    failures: [...new Set(runs.flatMap((r) => (r.error ? [`error: ${r.error}`] : r.failures)))],
    runs,
  };
}

const pct = (value: number | null) => (value === null ? "-" : `${Math.round(value * 100)}%`);

const TABLE_HEADER = ["case", "pass", "recall", "prec", "grounded", "steps", "tokens", "sec", "failures"];

function tableRows(summaries: CaseSummary[], previous?: Map<string, CaseSummary>): string[][] {
  return summaries.map((s) => {
    const before = previous?.get(s.id);
    const delta = before ? ` (${s.passRate >= before.passRate ? "+" : ""}${Math.round((s.passRate - before.passRate) * 100)})` : "";
    return [
      s.knownFailure ? `${s.id} (known)` : s.id,
      pct(s.passRate) + delta,
      pct(s.recall),
      pct(s.precision),
      pct(s.groundedRate),
      s.avgSteps.toFixed(1),
      Math.round(s.avgTokens).toString(),
      (s.avgMs / 1000).toFixed(1),
      s.failures.join("; "),
    ];
  });
}

function printTable(rows: string[][]) {
  const last = TABLE_HEADER.length - 1;
  const widths = TABLE_HEADER.map((h, i) => Math.max(h.length, ...rows.map((r) => (i === last ? 0 : r[i].length))));
  const line = (cells: string[]) => cells.map((c, i) => (i === last ? c : c.padEnd(widths[i]))).join("  ");
  console.log(line(TABLE_HEADER));
  rows.forEach((r) => console.log(line(r)));
}

async function main() {
  const { caseId, model, repeat, compare } = parseArgs();
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is not set (app/.env)");

  const selectedCases = caseId ? cases.filter((c) => c.id === caseId) : cases;
  if (selectedCases.length === 0) throw new Error(`No case "${caseId}"`);

  console.log(
    `Running ${selectedCases.length} case(s) x ${repeat} with ${model} (judge: ${JUDGE_MODEL_ID})`
  );
  const tasks = selectedCases.flatMap((evalCase) =>
    Array.from({ length: repeat }, () => () => runCase(evalCase, model))
  );
  const results = await runPool(tasks, CONCURRENCY);

  const summaries = selectedCases.map((evalCase, i) =>
    summarize(evalCase, results.slice(i * repeat, (i + 1) * repeat))
  );

  const previous = compare
    ? new Map<string, CaseSummary>(
        (JSON.parse(readFileSync(compare, "utf8")).cases as CaseSummary[]).map((s) => [s.id, s])
      )
    : undefined;

  const rows = tableRows(summaries, previous);
  printTable(rows);

  const allRuns = summaries.flatMap((s) => s.runs);
  const expectedToPass = summaries.filter((s) => !s.knownFailure).flatMap((s) => s.runs);
  console.log(
    `\nOverall: pass ${pct(meanOrNull(expectedToPass.map((r) => (r.pass ? 1 : 0))))} (known failures excluded)` +
      `, recall ${pct(meanOrNull(allRuns.map((r) => r.recall)))}` +
      `, grounded ${pct(meanOrNull(allRuns.map((r) => (r.grounded === null ? null : r.grounded ? 1 : 0))))}` +
      `, avg steps ${mean(allRuns.map((r) => r.steps)).toFixed(1)}` +
      `, total tokens ${allRuns.reduce((sum, r) => sum + r.tokens, 0)}` +
      `, forced final ${allRuns.filter((r) => r.forcedFinal).length}/${allRuns.length}`
  );

  mkdirSync(RESULTS_DIR, { recursive: true });
  const file = path.join(
    RESULTS_DIR,
    `${new Date().toISOString().replace(/[:.]/g, "-")}-${model}.json`
  );
  writeFileSync(
    file,
    JSON.stringify({ model, judgeModel: JUDGE_MODEL_ID, repeat, cases: summaries }, null, 2)
  );
  console.log(`Saved ${path.relative(process.cwd(), file)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
