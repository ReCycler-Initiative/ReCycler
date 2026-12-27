import { openai } from "@ai-sdk/openai";
import { generateText, Output } from "ai";
import { z } from "zod";
import type { ChatAgentTrace } from "../../src/lib/chat-agent/agent";
import type { ChatResponse } from "../../src/types";

export const JUDGE_MODEL_ID = process.env.EVAL_JUDGE_MODEL ?? "gpt-6-luna";

const Verdict = z.object({
  grounded: z.boolean(),
  reason: z.string().describe("One sentence explaining the verdict."),
});

export type Verdict = z.infer<typeof Verdict>;

// LLM-as-judge: checks that facts specific to this service (rules, hours,
// prices, handling instructions) come from the tool results and are not
// invented or contradicted.
export async function judgeGroundedness({
  message,
  response,
  trace,
  inlineContext,
}: {
  message: string;
  response: ChatResponse;
  trace: ChatAgentTrace;
  // Training materials that were in the prompt itself rather than fetched.
  inlineContext: string;
}): Promise<Verdict> {
  const sources = [
    ...(inlineContext ? [`[instructions in the prompt]\n${inlineContext}`] : []),
    ...trace.steps
      .flatMap((step) => step.toolResults)
      .map((r) => `[${r.tool}]\n${String(r.output)}`),
  ].join("\n\n") || "(no sources: the assistant did not look anything up)";

  const { output } = await generateText({
    model: openai(JUDGE_MODEL_ID),
    instructions: `You grade a recycling assistant. Decide whether its answer is grounded in the sources it retrieved.

Grounded means: every service-specific fact in the answer (opening hours, prices, limits, what is or is not accepted, handling instructions for a specific item) is stated in or directly follows from the sources, and nothing contradicts them.
General, harmless recycling common sense (e.g. "rinse the jar") does not make an answer ungrounded.
If the answer states service-specific facts but there are no sources, it is not grounded.
If the answer correctly says the information is not available, it is grounded.`,
    prompt: `User message:
${message || "(empty: user opened the chat)"}

Sources retrieved by the assistant:
${sources}

Assistant reply:
${response.reply}

Preparation tips shown to the user:
${response.preparationTips.map((t) => `- ${t.materialName}: ${t.tip}`).join("\n") || "(none)"}`,
    output: Output.object({ schema: Verdict }),
  });

  return output;
}
