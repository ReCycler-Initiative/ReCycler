import { getMessages } from "@/i18n/messages";
import { resolveLocale } from "@/i18n/locale-config";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ChatAgentRefusalError, runChatAgent } from "@/lib/chat-agent/agent";
import {
  loadMaterials,
  loadMultiSelectFields,
  loadTrainingMaterials,
  loadUseCaseInfo,
} from "@/lib/chat-agent/context";
import { buildMessages, isOpeningGreeting } from "@/lib/chat-agent/messages";
import { buildInstructions } from "@/lib/chat-agent/prompt";
import {
  createCollectionSpotFinder,
  createUseCaseLocationFinder,
} from "@/lib/chat-agent/locations";
import { resolveChatAnswer } from "@/lib/chat-agent/resolve";
import { createChatTools } from "@/lib/chat-agent/tools";
import { splitTrainingMaterials } from "@/lib/chat-agent/training";
import { classifyChatTopic, recordChatUsage } from "@/lib/usage-analytics-server";
import { ChatLocation, ChatResponse, ChatStreamEvent } from "@/types";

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
  // Shared by the user for nearest-location questions. Used for this request
  // only, never stored.
  userLocation: z
    .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
    .optional(),
});

class MissingApiKeyError extends Error {}

export async function POST(req: NextRequest) {
  let dictionary = getMessages(resolveLocale(null));

  try {
    const request = ChatRequest.parse(await req.json());
    const { useCaseId, currentSelectedCodes, currentSelectedFieldValues } = request;
    const locale = resolveLocale(request.locale);
    dictionary = getMessages(locale);
    // Answer used when the model refuses: keeps the user's selections as they were.
    const refusalFallback: ChatResponse = {
      reply: dictionary.api.chatRefusal,
      suggestedCodes: currentSelectedCodes,
      suggestedFieldValues: currentSelectedFieldValues,
      preparationTips: [],
      locations: [],
      needsUserLocation: false,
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

    const { trainingContext, searchableMaterials } = splitTrainingMaterials(trainingMaterials);
    const foundLocations = new Map<string, ChatLocation>();
    const tools = createChatTools({
      multiSelectFields,
      trainingMaterials: searchableMaterials,
      // Without a use case this is the /recycler demo, which shows the
      // kierrätys.info collection spots.
      locationFinder: useCaseId
        ? createUseCaseLocationFinder(useCaseId, request.userLocation)
        : createCollectionSpotFinder(materials, request.userLocation),
      foundLocations,
    });

    const instructions = buildInstructions({
      locale,
      materials,
      useCaseInfo,
      multiSelectFields,
      trainingContext,
      currentSelectedCodes,
      currentSelectedFieldValues,
      hasTrainingSearch: "search_training_materials" in tools,
    });
    const messages = buildMessages({ ...request, locale });
    const errorMessage = dictionary.api.chatError;

    // From here on errors are sent as stream events: the 200 status and
    // headers have already gone out.
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: ChatStreamEvent) =>
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));

        try {
          const { answer } = await runChatAgent({
            instructions,
            messages,
            tools: isOpeningGreeting(request) ? {} : tools,
            onToolStart: (tool) => send({ type: "status", tool }),
            onReply: (text) => send({ type: "reply", text }),
          });
          send({
            type: "done",
            response: resolveChatAnswer({
              answer,
              materials,
              multiSelectFields,
              currentSelectedFieldValues,
              foundLocations,
              locale,
            }),
          });
        } catch (err) {
          if (err instanceof ChatAgentRefusalError) {
            console.warn("[chat-agent] model refused:", err.message);
            send({ type: "done", response: refusalFallback });
          } else {
            console.error("Chat API error:", err);
            send({ type: "error", error: errorMessage });
          }
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "content-type": "application/x-ndjson; charset=utf-8",
        "cache-control": "no-cache, no-transform",
      },
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: dictionary.api.chatError }, { status: 400 });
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
