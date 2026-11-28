import { Locale } from "@/i18n/locale-config";
import { ModelMessage } from "ai";

const HISTORY_LIMIT = 10;

// The chat was just opened and the assistant greets first. The agent gets no
// tools then: with only the synthetic opening turn it tends to look things up
// for no reason.
export const isOpeningGreeting = ({
  history,
  message,
  imageBase64,
}: {
  history: unknown[];
  message: string;
  imageBase64?: string;
}) => history.length === 0 && !message && !imageBase64;

export function buildMessages({
  history,
  message,
  imageBase64,
  imageMimeType,
  locale,
}: {
  history: { role: "user" | "assistant"; content: string }[];
  message: string;
  imageBase64?: string;
  imageMimeType?: string;
  locale: Locale;
}): ModelMessage[] {
  const t = (en: string, fi: string) => (locale === "en" ? en : fi);

  const messages: ModelMessage[] = history.slice(-HISTORY_LIMIT).map((m) =>
    m.role === "assistant"
      ? { role: "assistant", content: m.content }
      : { role: "user", content: m.content }
  );

  if (imageBase64) {
    messages.push({
      role: "user",
      content: [
        {
          type: "image",
          image: imageBase64,
          mediaType: imageMimeType ?? "image/jpeg",
          providerOptions: { openai: { imageDetail: "low" } },
        },
        { type: "text", text: message || t("What is in this image?", "Mitä tässä kuvassa on?") },
      ],
    });
  } else if (message) {
    messages.push({ role: "user", content: message });
  }

  // The SDK rejects an empty conversation, so the opening greeting gets a
  // synthetic first turn.
  if (messages.length === 0) {
    messages.push({
      role: "user",
      content: t("(The user opened the chat.)", "(Käyttäjä avasi chatin.)"),
    });
  }

  return messages;
}
