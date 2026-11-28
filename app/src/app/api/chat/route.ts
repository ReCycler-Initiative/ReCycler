import { getMessages } from "@/i18n/messages";
import { resolveLocale } from "@/i18n/locale-config";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ChatAgentRefusalError, runChatAgent } from "@/lib/chat-agent/agent";
import {
  formatTrainingMaterials,
  loadMaterials,
  loadMultiSelectFields,
  loadTrainingMaterials,
  loadUseCaseInfo,
} from "@/lib/chat-agent/context";
import { buildMessages } from "@/lib/chat-agent/messages";
import { buildInstructions } from "@/lib/chat-agent/prompt";
import { resolveChatAnswer } from "@/lib/chat-agent/resolve";
import { createChatTools } from "@/lib/chat-agent/tools";
import { classifyChatTopic, recordChatUsage } from "@/lib/usage-analytics-server";
import { ChatResponse } from "@/types";

// Training materials up to this size are kept in the prompt as-is, since they
// may contain behavioural instructions. Larger ones are only reachable through
// the search_training_materials tool.
const INLINE_TRAINING_MATERIALS_MAX_CHARS = 8000;

const ChatRequest = z.object({
  message: z.string().default(""),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string() }))
    .default([]),
  imageBase64: z.string().optional(),
  imageMimeType: z.string().optional(),
  useCaseId: z.string().optional(),
  locale: z.string().optional(),
  currentSelectedCodes: z.array(z.number()).default([]),
  currentSelectedFieldValues: z.record(z.string(), z.array(z.number())).default({}),
  usageSessionId: z.string().optional(),
});

class MissingApiKeyError extends Error {}

export async function POST(req: NextRequest) {
  let dictionary = getMessages(resolveLocale(null));
  // Answer used when the model refuses: keeps the user's selections as they were.
  let refusalFallback: ChatResponse | null = null;

  try {
    const request = ChatRequest.parse(await req.json());
    const { useCaseId, currentSelectedCodes, currentSelectedFieldValues } = request;
    const locale = resolveLocale(request.locale);
    dictionary = getMessages(locale);
    refusalFallback = {
      reply: dictionary.api.chatRefusal,
      suggestedCodes: currentSelectedCodes,
      suggestedFieldValues: currentSelectedFieldValues,
      preparationTips: [],
    };

    await recordChatUsage(
      useCaseId,
      request.usageSessionId,
      classifyChatTopic(request.message, Boolean(request.imageBase64)),
      Boolean(request.imageBase64),
      currentSelectedCodes.length
    );

    if (!process.env.OPENAI_API_KEY) {
      throw new MissingApiKeyError("No OpenAI API key available");
    }

    const [materials, trainingMaterials, useCaseInfo, multiSelectFields] = await Promise.all([
      loadMaterials(),
      useCaseId ? loadTrainingMaterials(useCaseId) : Promise.resolve([]),
      useCaseId ? loadUseCaseInfo(useCaseId) : Promise.resolve(null),
      useCaseId ? loadMultiSelectFields(useCaseId) : Promise.resolve([]),
    ]);

    const formattedTrainingMaterials = formatTrainingMaterials(trainingMaterials);
    const inlineTrainingMaterials =
      formattedTrainingMaterials.length <= INLINE_TRAINING_MATERIALS_MAX_CHARS;
    const tools = createChatTools({
      multiSelectFields,
      trainingMaterials: inlineTrainingMaterials ? [] : trainingMaterials,
    });

    const answer = await runChatAgent({
      instructions: buildInstructions({
        locale,
        materials,
        useCaseInfo,
        multiSelectFields,
        trainingContext: inlineTrainingMaterials ? formattedTrainingMaterials : "",
        currentSelectedCodes,
        currentSelectedFieldValues,
        hasTrainingSearch: "search_training_materials" in tools,
      }),
      messages: buildMessages({ ...request, locale }),
      tools,
    });

    return NextResponse.json(
      resolveChatAnswer({
        answer,
        materials,
        multiSelectFields,
        currentSelectedFieldValues,
        locale,
      })
    );
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: dictionary.api.chatError }, { status: 400 });
    }
    if (err instanceof ChatAgentRefusalError && refusalFallback) {
      console.warn("[chat-agent] model refused:", err.message);
      return NextResponse.json(refusalFallback);
    }
    if (err instanceof MissingApiKeyError) {
      console.error("Chat API key not configured:", err.message);
      return NextResponse.json(
        { error: dictionary.api.chatUnavailable },
        { status: 503 }
      );
    }
    console.error("Chat API error:", err);
    return NextResponse.json(
      { error: dictionary.api.chatError },
      { status: 500 }
    );
  }
}
