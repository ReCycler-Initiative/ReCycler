import { openai } from "@ai-sdk/openai";
import { ModelMessage, Output, stepCountIs, streamText, ToolSet, TypeValidationError } from "ai";
import { ChatAgentAnswer } from "./schema";
import { SINGLE_CALL_TOOLS } from "./tools";

export const DEFAULT_MODEL_ID = "gpt-4o-mini";
const MAX_STEPS = 5;

// The model declined to answer (e.g. an image it will not describe).
export class ChatAgentRefusalError extends Error {}

// The OpenAI provider does not parse "refusal" message content, so a refusal
// surfaces as a response validation error. Returns the refusal text if so.
function getRefusal(err: unknown): string | null {
  if (!TypeValidationError.isInstance(err)) return null;
  const output = (err.value as { output?: { content?: { type?: string; refusal?: string }[] }[] })
    ?.output;
  const refusal = output
    ?.flatMap((item) => item.content ?? [])
    .find((content) => content.type === "refusal");
  return refusal ? (refusal.refusal ?? "") : null;
}

const toolCallKey = (call: { toolName: string; input: unknown }) =>
  `${call.toolName}:${JSON.stringify(call.input)}`;

export type ChatAgentTrace = {
  steps: {
    toolCalls: { tool: string; input: unknown }[];
    toolResults: { tool: string; output: unknown }[];
    inputTokens: number | undefined;
    outputTokens: number | undefined;
    ms: number;
  }[];
  inputTokens: number | undefined;
  outputTokens: number | undefined;
  // True when the loop had to cut off tool calls to get an answer.
  forcedFinal: boolean;
};

// Streams the agent's progress through the optional callbacks: onToolStart
// when a tool begins, onReply with the reply text written so far. Resolves with
// the validated answer once the loop is done.
export async function runChatAgent({
  instructions,
  messages,
  tools,
  modelId = DEFAULT_MODEL_ID,
  log = true,
  onToolStart,
  onReply,
}: {
  instructions: string;
  messages: ModelMessage[];
  tools: ToolSet;
  modelId?: string;
  log?: boolean;
  onToolStart?: (toolName: string) => void;
  onReply?: (text: string) => void;
}): Promise<{ answer: ChatAgentAnswer; trace: ChatAgentTrace }> {
  let forcedFinal = false;
  // streamText reports errors here instead of throwing them; the promises
  // below only reject with a generic "no output" error.
  let streamError: unknown;

  const result = streamText({
    model: openai(modelId),
    instructions,
    messages,
    tools,
    output: Output.object({ schema: ChatAgentAnswer }),
    stopWhen: stepCountIs(MAX_STEPS),
    // Force a final answer on the last allowed step, or as soon as the model
    // only repeats tool calls it has already made (it already has the results).
    // Single-call tools are removed once used.
    prepareStep: ({ stepNumber, steps }) => {
      const lastStep = steps.at(-1);
      if (!lastStep || lastStep.toolCalls.length === 0) return undefined;

      if (stepNumber === MAX_STEPS - 1) {
        forcedFinal = true;
        return { toolChoice: "none" };
      }

      const earlierCalls = new Set(steps.slice(0, -1).flatMap((s) => s.toolCalls.map(toolCallKey)));
      if (lastStep.toolCalls.every((call) => earlierCalls.has(toolCallKey(call)))) {
        if (log) console.info("[chat-agent] repeated tool calls, forcing final answer");
        forcedFinal = true;
        return { toolChoice: "none" };
      }

      const usedSingleCallTools = new Set(
        steps.flatMap((s) => s.toolCalls.map((call) => call.toolName)).filter((name) => SINGLE_CALL_TOOLS.includes(name))
      );
      if (usedSingleCallTools.size === 0) return undefined;

      const activeTools = Object.keys(tools).filter((name) => !usedSingleCallTools.has(name));
      return activeTools.length > 0 ? { activeTools } : { toolChoice: "none" };
    },
    onStepEnd: (step) => {
      if (!log) return;
      console.info(
        `[chat-agent] step ${step.stepNumber}: ${step.finishReason}`,
        JSON.stringify({
          toolCalls: step.toolCalls.map((call) => ({ tool: call.toolName, input: call.input })),
          inputTokens: step.usage.inputTokens,
          outputTokens: step.usage.outputTokens,
          ms: step.performance.stepTimeMs,
        })
      );
    },
    onToolExecutionStart: (event) => onToolStart?.(event.toolCall.toolName),
    onError: ({ error }) => {
      streamError = error;
    },
  });

  let answer: ChatAgentAnswer;
  let steps: Awaited<typeof result.steps>;
  let totalUsage: Awaited<typeof result.totalUsage>;
  try {
    // reply is the first property in the schema, so it streams before the
    // selections are written.
    let lastReply = "";
    for await (const partial of result.partialOutputStream) {
      const reply = partial?.reply;
      if (typeof reply === "string" && reply !== lastReply) {
        lastReply = reply;
        onReply?.(reply);
      }
    }
    [answer, steps, totalUsage] = await Promise.all([result.output, result.steps, result.totalUsage]);
  } catch (err) {
    const refusal = getRefusal(streamError) ?? getRefusal(err);
    if (refusal !== null) throw new ChatAgentRefusalError(refusal);
    throw streamError ?? err;
  }

  const trace: ChatAgentTrace = {
    steps: steps.map((step) => ({
      toolCalls: step.toolCalls.map((call) => ({ tool: call.toolName, input: call.input })),
      toolResults: step.toolResults.map((r) => ({ tool: r.toolName, output: r.output })),
      inputTokens: step.usage.inputTokens,
      outputTokens: step.usage.outputTokens,
      ms: step.performance.stepTimeMs,
    })),
    inputTokens: totalUsage.inputTokens,
    outputTokens: totalUsage.outputTokens,
    forcedFinal,
  };

  if (log) {
    console.info(
      `[chat-agent] done in ${steps.length} step(s)`,
      JSON.stringify({ inputTokens: trace.inputTokens, outputTokens: trace.outputTokens })
    );
  }

  return { answer, trace };
}
