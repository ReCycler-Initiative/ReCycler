"use client";

import { AiTransparencyNotice } from "@/components/ai-transparency-notice";
import { getCategoryIcon } from "@/components/category-icon";
import { useLocale, useMessages } from "@/i18n/locale-provider";
import { localizeMaterialNameCandidate } from "@/lib/material-translations";
import { getFields, getMaterials, streamChat } from "@/services/api";
import { ChatLocation, Material } from "@/types";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Camera,
  LocateFixed,
  Mic,
  MicOff,
  RecycleIcon,
  SendHorizonal,
  X,
} from "lucide-react";
// Loaded here as well as in the map preview: a stylesheet imported only by a
// next/dynamic component can be missing when the preview first renders.
import "mapbox-gl/dist/mapbox-gl.css";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { formatDistance } from "@/lib/format-distance";
import { getUsageSessionId } from "@/lib/usage-analytics";
import { getNameIconEntry, hexToRgba, iconMap } from "./materials";
import { Button } from "./ui/button";
import { Textarea } from "./ui/textarea";

type Message = {
  role: "user" | "assistant";
  content: string;
  imagePreview?: string;
  locations?: ChatLocation[];
  needsUserLocation?: boolean;
};
type UserLocation = { lat: number; lng: number };

const ChatMapPreview = dynamic(() => import("./chat-map-preview"), { ssr: false });
type CartMaterial = Material & { baseHex?: string; icon?: React.ReactNode };
type PendingImage = { base64: string; mimeType: string; previewUrl: string };

export const AiMaterialPrompt = ({
  selectedCodes,
  onSelectedCodesChange,
  selectedFieldValues = {},
  onSelectedFieldValuesChange,
  selectedTypeIds = [],
  organizationId,
  useCaseId,
  ctaText = "Näytä kohteet",
  resultsBasePath,
  onResultsNavigate,
  showPreparationTips = true,
}: {
  selectedCodes: number[];
  onSelectedCodesChange: (codes: number[]) => void;
  selectedFieldValues?: Record<string, number[]>;
  onSelectedFieldValuesChange?: (values: Record<string, number[]>) => void;
  selectedTypeIds?: string[];
  organizationId?: string;
  useCaseId?: string;
  ctaText?: string;
  resultsBasePath?: string;
  onResultsNavigate?: () => void;
  showPreparationTips?: boolean;
}) => {
  const { locale } = useLocale();
  const dictionary = useMessages();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  // Reply text streamed so far, and the lookup the assistant is doing
  // (tool name) before any text has arrived.
  const [streamingReply, setStreamingReply] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  // Shared only after the user presses "use my location"; sent with each
  // following request.
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null);
  const [locationDenied, setLocationDenied] = useState(false);
  // Locations found in the latest answer, previewed above the selections.
  const [previewLocations, setPreviewLocations] = useState<ChatLocation[]>([]);
  const [preparationTips, setPreparationTips] = useState<
    { materialName: string; tip: string }[]
  >([]);
  const [pendingImage, setPendingImage] = useState<PendingImage | null>(null);
  const [showCamera, setShowCamera] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recognitionRef = useRef<any>(null);
  const initialized = useRef(false);
  const selectedCodesRef = useRef(selectedCodes);
  const selectedFieldValuesRef = useRef(selectedFieldValues);

  const [speechSupported, setSpeechSupported] = useState(false);

  useEffect(() => {
    setSpeechSupported(
      "SpeechRecognition" in window || "webkitSpeechRecognition" in window
    );
  }, []);

  const { data: materials } = useQuery({
    queryKey: ["materials", locale],
    queryFn: () => getMaterials(locale),
    staleTime: Infinity,
  });

  const { data: fieldsData } = useQuery({
    queryKey: ["fields", organizationId, useCaseId],
    queryFn: () => getFields(organizationId!, useCaseId!),
    enabled: !!(organizationId && useCaseId),
    staleTime: Infinity,
  });

  useEffect(() => {
    selectedCodesRef.current = selectedCodes;
  }, [selectedCodes]);

  useEffect(() => {
    selectedFieldValuesRef.current = selectedFieldValues;
  }, [selectedFieldValues]);

  const cartMaterials: CartMaterial[] = (materials ?? [])
    .filter((m) => selectedCodes.includes(m.code))
    .map((m) => {
      const match = iconMap.find((i) => i.code === m.code);
      return { ...m, baseHex: match?.baseHex, icon: match?.icon };
    });

  const selectedFieldEntries = (fieldsData ?? [])
    .filter((field) => field.field_type === "multi_select")
    .map((field) => {
      const selectedIndices = selectedFieldValues[field.id] ?? [];
      const choices = field.options?.choices ?? [];
      const selectedChoices = selectedIndices.flatMap((index) => {
        const rawValue = choices[index];
        if (!rawValue) return [];

        const visual = getNameIconEntry(rawValue);

        return [
          {
            index,
            rawValue,
            label: localizeMaterialNameCandidate(rawValue, locale),
            baseHex: field.options?.choiceColors?.[rawValue] ?? visual?.baseHex ?? "#475569",
            icon: getCategoryIcon(field.options?.choiceIcons?.[rawValue]) ?? visual?.icon,
          },
        ];
      });

      return {
        fieldId: field.id,
        fieldName: field.name,
        values: selectedChoices,
      };
    })
    .filter((field) => field.values.length > 0);

  const resultsBaseHref = resultsBasePath ?? "/recycler/results";

  const buildResultsHref = (location?: ChatLocation) => {
    const params = new URLSearchParams();
    if (selectedCodes.length) params.set("materials", selectedCodes.join(","));
    for (const [fieldId, indices] of Object.entries(selectedFieldValues)) {
      if (indices.length) params.set(`field_${fieldId}`, indices.join(","));
    }
    if (selectedTypeIds.length) params.set("types", selectedTypeIds.join(","));
    // Highlight the previewed locations on the full map, and open the given
    // one (from its own map button).
    if (previewLocations.length) {
      params.set("highlight", previewLocations.map((l) => l.id).join(","));
    }
    if (location) params.set("location", location.id);
    const query = params.toString();
    return query ? `${resultsBaseHref}?${query}` : resultsBaseHref;
  };

  const resultsHref = buildResultsHref();

  const removeCartMaterial = (materialCode: number) => {
    onSelectedCodesChange(
      selectedCodes.filter((code) => code !== materialCode)
    );
    setPreparationTips((currentTips) =>
      currentTips.filter((tip) => {
        const material = materials?.find((item) => item.code === materialCode);
        return tip.materialName !== material?.name;
      })
    );
  };

  const removeFieldSelection = (fieldId: string, indexToRemove: number) => {
    if (!onSelectedFieldValuesChange) return;

    const nextValues =
      selectedFieldValues[fieldId]?.filter(
        (index) => index !== indexToRemove
      ) ?? [];

    onSelectedFieldValuesChange({
      ...selectedFieldValues,
      [fieldId]: nextValues,
    });
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading, streamingReply]);


  // Fetch greeting on mount
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    setLoading(true);
    streamChat(
      {
        message: "",
        history: [],
        organizationId,
        useCaseId,
        locale,
        currentSelectedCodes: selectedCodesRef.current,
        currentSelectedFieldValues: selectedFieldValuesRef.current,
      },
      {
        onStatus: setStatus,
        onReply: (text) => {
          setStatus(null);
          setStreamingReply(text);
        },
      }
    )
      .then((res) => {
        setMessages([{ role: "assistant", content: res.reply }]);
        if (selectedCodesRef.current.length === 0) {
          onSelectedCodesChange(res.suggestedCodes);
        }
        if (
          onSelectedFieldValuesChange &&
          Object.keys(res.suggestedFieldValues ?? {}).length > 0
        ) {
          onSelectedFieldValuesChange(res.suggestedFieldValues);
        }
        setPreparationTips(res.preparationTips);
      })
      .catch(() => {
        setMessages([
          {
            role: "assistant",
            content: dictionary.materials.greetingFallback,
          },
        ]);
      })
      .finally(() => {
        setStreamingReply("");
        setStatus(null);
        setLoading(false);
      });
  }, [
    dictionary.materials.greetingFallback,
    locale,
    onSelectedCodesChange,
    onSelectedFieldValuesChange,
    organizationId,
    useCaseId,
  ]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const base64 = dataUrl.split(",")[1];
      setPendingImage({ base64, mimeType: file.type, previewUrl: dataUrl });
    };
    reader.readAsDataURL(file);
    // Reset so the same file can be re-selected
    e.target.value = "";
  };

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setShowCamera(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play();
        }
      }, 50);
    } catch {
      // Fallback: open file picker if camera access denied or unavailable
      fileInputRef.current?.click();
    }
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setShowCamera(false);
  };

  type SpeechRecognitionEventLike = {
    resultIndex: number;
    results: {
      length: number;
      [index: number]: {
        0: { transcript: string };
        isFinal: boolean;
      };
    };
  };

  type SpeechRecognitionLike = {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    onstart: null | (() => void);
    onresult: null | ((e: SpeechRecognitionEventLike) => void);
    onend: null | (() => void);
    onerror: null | (() => void);
    start: () => void;
    stop: () => void;
  };

  type SpeechRecognitionCtorLike = new () => SpeechRecognitionLike;

  const toggleListening = () => {
    const w = window as Window & {
      SpeechRecognition?: SpeechRecognitionCtorLike;
      webkitSpeechRecognition?: SpeechRecognitionCtorLike;
    };

    const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!SR) return;

    if (isListening) {
      recognitionRef.current?.stop();
      return;
    }

    const recognition = new SR();
    recognition.lang = locale === "en" ? "en-US" : "fi-FI";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognitionRef.current = recognition;

    let finalTranscript = "";
    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalTranscript += t;
        else interim = t;
      }
      setInput(finalTranscript || interim);
    };
    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
    };
    recognition.onerror = () => {
      setIsListening(false);
      recognitionRef.current = null;
    };
    recognition.start();
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")!.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    setPendingImage({
      base64: dataUrl.split(",")[1],
      mimeType: "image/jpeg",
      previewUrl: dataUrl,
    });
    stopCamera();
  };

  // Sends `text` with the earlier `history`; `shown` is the conversation
  // displayed while the answer streams in.
  const ask = async ({
    text,
    image,
    history,
    shown,
    location,
  }: {
    text: string;
    image?: PendingImage | null;
    history: Message[];
    shown: Message[];
    location: UserLocation | null;
  }) => {
    setMessages(shown);
    setLoading(true);

    try {
      const res = await streamChat(
        {
          message: text,
          history,
          imageBase64: image?.base64,
          imageMimeType: image?.mimeType,
          organizationId,
          useCaseId,
          locale,
          currentSelectedCodes: selectedCodesRef.current,
          currentSelectedFieldValues: selectedFieldValuesRef.current,
          usageSessionId: getUsageSessionId(),
          userLocation: location ?? undefined,
        },
        {
          onStatus: setStatus,
          onReply: (reply) => {
            setStatus(null);
            setStreamingReply(reply);
          },
        }
      );
      setMessages([
        ...shown,
        {
          role: "assistant",
          content: res.reply,
          locations: res.locations,
          needsUserLocation: res.needsUserLocation,
        },
      ]);
      setPreviewLocations(res.locations);
      onSelectedCodesChange(res.suggestedCodes);
      if (onSelectedFieldValuesChange) {
        onSelectedFieldValuesChange(res.suggestedFieldValues ?? {});
      }
      setPreparationTips(res.preparationTips);
    } catch {
      setMessages([
        ...shown,
        {
          role: "assistant",
          content: dictionary.materials.errorFallback,
        },
      ]);
    } finally {
      setStreamingReply("");
      setStatus(null);
      setLoading(false);
    }
  };

  const sendMessage = async (e?: FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if ((!text && !pendingImage) || loading) return;

    const userMessage: Message = {
      role: "user",
      content: text || "📷 Kuva",
      imagePreview: pendingImage?.previewUrl,
    };
    setInput("");
    const imageToSend = pendingImage;
    setPendingImage(null);
    await ask({
      text,
      image: imageToSend,
      history: messages,
      shown: [...messages, userMessage],
      location: userLocation,
    });
  };

  // Asks the browser for the user's position (only when they press the
  // button), then asks the question that needed it again, replacing the
  // answer that asked for the location.
  const shareLocation = () => {
    if (!navigator.geolocation) {
      setLocationDenied(true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const location = { lat: position.coords.latitude, lng: position.coords.longitude };
        setUserLocation(location);
        setLocationDenied(false);

        let questionIndex = messages.length - 1;
        while (questionIndex >= 0 && messages[questionIndex].role !== "user") questionIndex--;
        if (questionIndex < 0) return;
        const question = messages[questionIndex];
        ask({
          text: question.content === "📷 Kuva" ? "" : question.content,
          history: messages.slice(0, questionIndex),
          shown: messages.slice(0, questionIndex + 1),
          location,
        });
      },
      () => setLocationDenied(true),
      { timeout: 10000, maximumAge: 5 * 60 * 1000 }
    );
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Kameramodaali */}
      {showCamera && (
        <div className="fixed inset-0 z-50 bg-black/80 flex flex-col items-center justify-center gap-6 p-4">
          <video
            ref={videoRef}
            className="rounded-xl w-full max-w-lg max-h-[65vh] object-cover"
            autoPlay
            playsInline
            muted
          />
          <div className="flex gap-3">
            <Button size="lg" onClick={capturePhoto}>
              {dictionary.materials.takePhoto}
            </Button>
            <Button
              size="lg"
              variant="outline"
              onClick={stopCamera}
              className="bg-white text-black"
            >
              {dictionary.materials.cancel}
            </Button>
          </div>
        </div>
      )}

      {/* Viestihistoria */}
      <div className="flex flex-col gap-3 max-h-[40vh] overflow-y-auto pr-1">
        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex flex-col gap-2 ${msg.role === "user" ? "items-end" : "items-start"}`}
          >
            <div
              className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed flex flex-col gap-2 ${
                msg.role === "user"
                  ? "bg-black text-white rounded-br-sm"
                  : "bg-gray-100 text-gray-800 rounded-bl-sm"
              }`}
            >
              {msg.imagePreview && (
                <Image
                  src={msg.imagePreview}
                  alt={dictionary.materials.imageAltSent}
                  width={192}
                  height={192}
                  unoptimized
                  className="rounded-lg max-h-48 w-auto object-contain"
                />
              )}
              {msg.content !== "📷 Kuva" && <span>{msg.content}</span>}
              {msg.locations && msg.locations.length > 0 && (
                <ol className="list-decimal pl-5 space-y-1">
                  {msg.locations.map((location) => (
                    <li key={location.id}>
                      <span className="font-medium">{location.name}</span>
                      {location.address && `, ${location.address}`}
                      {location.distanceMeters !== undefined &&
                        ` (${formatDistance(location.distanceMeters, locale)})`}
                    </li>
                  ))}
                </ol>
              )}
            </div>
            {msg.needsUserLocation && i === messages.length - 1 && !loading && (
              <div className="flex flex-col gap-1 max-w-[82%]">
                <Button type="button" variant="outline" size="sm" className="self-start" onClick={shareLocation}>
                  <LocateFixed className="mr-1.5 h-4 w-4" />
                  {dictionary.materials.useMyLocation}
                </Button>
                {locationDenied && (
                  <p className="text-xs text-gray-500">{dictionary.materials.locationDenied}</p>
                )}
              </div>
            )}
          </div>
        ))}

        {loading && streamingReply && (
          <div className="flex justify-start">
            <div className="max-w-[82%] rounded-2xl rounded-bl-sm px-4 py-2.5 text-sm leading-relaxed bg-gray-100 text-gray-800">
              <span>{streamingReply}</span>
            </div>
          </div>
        )}

        {loading && !streamingReply && (
          <div className="flex justify-start">
            <div className="bg-gray-100 rounded-2xl rounded-bl-sm px-4 py-3 flex gap-2 items-center">
              <span className="flex gap-1 items-center">
                <span className="w-1.5 h-1.5 rounded-full bg-gray-400 animate-bounce [animation-delay:-0.3s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-gray-400 animate-bounce [animation-delay:-0.15s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-gray-400 animate-bounce" />
              </span>
              {status === "get_choice_info" && (
                <span className="text-xs text-gray-500">{dictionary.materials.statusChoiceInfo}</span>
              )}
              {status === "search_training_materials" && (
                <span className="text-xs text-gray-500">{dictionary.materials.statusSearching}</span>
              )}
              {(status === "find_locations" || status === "find_nearest_locations") && (
                <span className="text-xs text-gray-500">{dictionary.materials.statusLocations}</span>
              )}
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Syöttökenttä */}
      <form
        onSubmit={sendMessage}
        className="flex flex-col gap-2 border border-gray-200 rounded-xl p-2 bg-white focus-within:ring-2 focus-within:ring-black focus-within:ring-offset-1"
      >
        {pendingImage && (
          <div className="relative self-start">
            <Image
              src={pendingImage.previewUrl}
              alt={dictionary.materials.imageAltSelected}
              width={96}
              height={96}
              unoptimized
              className="h-24 w-24 object-cover rounded-lg border border-gray-200"
            />
            <button
              type="button"
              onClick={() => setPendingImage(null)}
              className="absolute -top-1.5 -right-1.5 bg-gray-700 text-white rounded-full p-0.5 hover:bg-gray-900"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />
        <Textarea
          placeholder={dictionary.materials.placeholder}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={1}
          className="resize-none text-sm border-0 shadow-none focus-visible:ring-0 p-1 w-full"
          disabled={loading}
        />
        <div className="flex items-center justify-between">
          <div className="flex gap-1">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8 text-gray-500 hover:text-black"
              onClick={() => startCamera()}
              disabled={loading}
              title={dictionary.materials.takePhoto}
            >
              <Camera className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className={`h-8 w-8 transition-colors ${
                isListening
                  ? "text-red-500 hover:text-red-600 animate-pulse"
                  : "text-gray-500 hover:text-black"
              }`}
              onClick={toggleListening}
              disabled={loading || speechSupported}
              title={
                isListening
                  ? dictionary.materials.stopListening
                  : dictionary.materials.speakMessage
              }
            >
              {isListening ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </Button>
          </div>
          <Button
            type="submit"
            size="icon"
            disabled={loading || (!input.trim() && !pendingImage)}
            className="shrink-0 h-8 w-8"
          >
            <SendHorizonal className="h-4 w-4" />
          </Button>
        </div>
      </form>

      {/* Valitut materiaalit */}
      <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 flex flex-col gap-3">
        <p className="text-sm font-medium text-gray-700">
          {dictionary.materials.selected} (
          {cartMaterials.length +
            selectedFieldEntries.reduce(
              (sum, field) => sum + field.values.length,
              0
            )}
          )
        </p>

        {cartMaterials.length === 0 && selectedFieldEntries.length === 0 ? (
          <p className="text-xs text-gray-400 italic">
            {dictionary.materials.selectedEmpty}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {cartMaterials.map((m) => (
                <div
                  key={m.code}
                  className="relative flex aspect-square flex-col items-center justify-center rounded-sm px-2 py-2 text-center text-white ring-4 ring-yellow-400"
                  style={{
                    backgroundColor: m.baseHex
                      ? hexToRgba(m.baseHex, 1)
                      : "#4b5563",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => removeCartMaterial(m.code)}
                    className="absolute right-1 top-1 rounded-full bg-black/45 p-1 text-white transition hover:bg-black/70"
                    aria-label={`${dictionary.materials.removeMaterialAria} ${m.name}`}
                    title={`${dictionary.materials.removeMaterialTitle} ${m.name}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                  <div className="mb-2 transform scale-125">
                    {m.icon ?? <RecycleIcon />}
                  </div>
                  <span className="text-sm">{m.name}</span>
                </div>
              ))}

              {selectedFieldEntries.flatMap((field) =>
                field.values.map((value) => (
                  <div
                    key={`${field.fieldId}-${value.index}`}
                    className="relative flex aspect-square flex-col items-center justify-center rounded-sm px-2 py-2 text-center text-white ring-4 ring-yellow-400"
                    style={{
                      backgroundColor: value.baseHex
                        ? hexToRgba(value.baseHex, 1)
                        : "#4b5563",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        removeFieldSelection(field.fieldId, value.index)
                      }
                      className="absolute right-1 top-1 rounded-full bg-black/45 p-1 text-white transition hover:bg-black/70"
                      aria-label={`${dictionary.materials.removeMaterialAria} ${value.label}`}
                      title={`${dictionary.materials.removeMaterialTitle} ${value.label}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                    <div className="mb-2 transform scale-125">
                      {value.icon ?? <RecycleIcon />}
                    </div>
                    <span className="text-sm">{value.label}</span>
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {showPreparationTips && preparationTips.length > 0 && (
          <ul className="flex flex-col gap-1.5 border-t border-gray-200 pt-3">
            {preparationTips.map((t) => (
              <li
                key={t.materialName}
                className="text-xs text-gray-600 flex gap-1.5"
              >
                <span className="font-semibold shrink-0">
                  {t.materialName}:
                </span>
                <span>{t.tip}</span>
              </li>
            ))}
          </ul>
        )}

        {previewLocations.length > 0 && (
          <ChatMapPreview
            // New locations start with every item collapsed.
            key={previewLocations.map((l) => l.id).join(",")}
            locations={previewLocations}
            userLocation={userLocation}
            hrefFor={buildResultsHref}
            onNavigate={onResultsNavigate}
          />
        )}

        <Button asChild size="lg" className="w-full mt-1">
          <Link href={resultsHref} onClick={onResultsNavigate}>
            {ctaText}
            <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </Button>
      </div>

      <AiTransparencyNotice
        title={dictionary.aiTransparency.title}
        summary={dictionary.aiTransparency.summary}
        body={dictionary.aiTransparency.materialsBody}
        detail={dictionary.aiTransparency.materialsDetail}
        legalReference={dictionary.aiTransparency.legalReference}
      />
    </div>
  );
};
