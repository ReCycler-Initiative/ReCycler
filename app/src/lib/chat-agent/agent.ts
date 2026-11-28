import { openai } from "@ai-sdk/openai";
import { generateText, ModelMessage, Output, stepCountIs, ToolSet } from "ai";
import { ChatAgentAnswer } from "./schema";

const MODEL_ID = "gpt-4o-mini";
const MAX_STEPS = 5;

const toolCallKey = (call: { toolName: string; input: unknown }) =>
  `${call.toolName}:${JSON.stringify(call.input)}`;

export async function runChatAgent({
  instructions,
  messages,
  tools,
}: {
  instructions: string;
  messages: ModelMessage[];
  tools: ToolSet;
}): Promise<ChatAgentAnswer> {
  const result = await generateText({
    model: openai(MODEL_ID),
    instructions,
    messages,
    tools,
    output: Output.object({ schema: ChatAgentAnswer }),
    stopWhen: stepCountIs(MAX_STEPS),
    // Force a final answer on the last allowed step, or as soon as the model
    // only repeats tool calls it has already made (it already has the results).
    prepareStep: ({ stepNumber, steps }) => {
      if (stepNumber === MAX_STEPS - 1) return { toolChoice: "none" };

      const lastStep = steps.at(-1);
      if (!lastStep || lastStep.toolCalls.length === 0) return undefined;

      const earlierCalls = new Set(steps.slice(0, -1).flatMap((s) => s.toolCalls.map(toolCallKey)));
      if (lastStep.toolCalls.every((call) => earlierCalls.has(toolCallKey(call)))) {
        console.info("[chat-agent] repeated tool calls, forcing final answer");
        return { toolChoice: "none" };
      }
      return undefined;
    },
    onStepEnd: (step) => {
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
  });

  console.info(
    `[chat-agent] done in ${result.steps.length} step(s)`,
    JSON.stringify({
      inputTokens: result.totalUsage.inputTokens,
      outputTokens: result.totalUsage.outputTokens,
    })
  );

  return result.output;
}
