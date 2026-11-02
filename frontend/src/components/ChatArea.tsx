"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import LocalIcon from "@/components/LocalIcon";
import { Message, ModelInfo, ResponsePreferences, SourceCitation, StreamStatus } from "@/types";
import MarkdownRenderer from "./MarkdownRenderer";

interface ChatAreaProps {
  accountId: string;
  currentChatId: string | null;
  currentChatTitle: string;
  profileDisplayName: string;
  profileAvatarDataUrl: string;
  chatSystemPrompt: string;
  onSaveChatSystemPrompt: (prompt: string) => Promise<void>;
  isSidebarOpen: boolean;
  onToggleDesktopSidebar: () => void;
  messages: Message[];
  hasOlderMessages: boolean;
  loadingOlderMessages: boolean;
  onLoadOlderMessages: () => void;
  models: ModelInfo[];
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
  webSearchEnabled: boolean;
  memoryEnabled: boolean;
  onToggleWebSearch: () => void;
  onToggleMemory: () => void;
  onSendMessage: (
    text: string,
    retryMessageId?: string,
    responsePreferences?: ResponsePreferences,
    imageAttachment?: { dataUrl: string; name: string }
  ) => void;
  onNewChat: () => void;
  onOpenMobileSidebar: () => void;
  isStreaming: boolean;
  streamStatus: StreamStatus;
  currentStreamContent: string;
  currentStreamSources: SourceCitation[];
  onStopStreaming: () => void;
}

interface PromptTemplate {
  name: string;
  prompt: string;
  custom?: boolean;
}

const PROMPT_TEMPLATES: PromptTemplate[] = [
  {
    name: "Explain a concept",
    prompt: "Explain this concept clearly, using a simple example:",
  },
  {
    name: "Review code",
    prompt: "Review the following code for bugs, edge cases, and improvements:",
  },
  {
    name: "Summarize",
    prompt: "Summarize the following into the key takeaways:",
  },
];

export default function ChatArea({
  accountId,
  currentChatId,
  currentChatTitle,
  profileDisplayName,
  profileAvatarDataUrl,
  chatSystemPrompt,
  onSaveChatSystemPrompt,
  isSidebarOpen,
  onToggleDesktopSidebar,
  messages,
  hasOlderMessages,
  loadingOlderMessages,
  onLoadOlderMessages,
  models,
  selectedModel,
  onSelectModel,
  webSearchEnabled,
  memoryEnabled,
  onToggleWebSearch,
  onToggleMemory,
  onSendMessage,
  onNewChat,
  onOpenMobileSidebar,
  isStreaming,
  streamStatus,
  currentStreamContent,
  currentStreamSources,
  onStopStreaming,
}: ChatAreaProps) {
  const [inputText, setInputText] = useState("");
  const [imageAttachment, setImageAttachment] = useState<{ dataUrl: string; name: string } | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [tone, setTone] = useState<ResponsePreferences["tone"]>("balanced");
  const [responseLength, setResponseLength] =
    useState<ResponsePreferences["length"]>("balanced");
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [promptTemplates, setPromptTemplates] = useState(PROMPT_TEMPLATES);
  const [newTemplateName, setNewTemplateName] = useState("");
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [savingInstructions, setSavingInstructions] = useState(false);
  const [instructionSaveError, setInstructionSaveError] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const conversationRiverRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const instructionsRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const promptTemplatesStorageKey = `ionx-prompt-templates:${accountId}`;
  const chatDraftsStorageKey = `ionx-chat-drafts:${accountId}`;

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      try {
        const stored = JSON.parse(
          localStorage.getItem(promptTemplatesStorageKey) || "[]"
        ) as unknown;
        if (
          active &&
          Array.isArray(stored) &&
          stored.every(
            (item): item is PromptTemplate =>
              typeof item === "object" &&
              item !== null &&
              "name" in item &&
              typeof item.name === "string" &&
              "prompt" in item &&
              typeof item.prompt === "string"
          )
        ) {
          setPromptTemplates([
            ...PROMPT_TEMPLATES,
            ...stored.filter((item) => item.custom),
          ]);
        }
      } catch (error) {
        console.warn("Could not load saved prompt templates:", error);
      }
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [promptTemplatesStorageKey]);

  const setDraftText = (value: string) => {
    setInputText(value);
    try {
      const drafts = JSON.parse(
        localStorage.getItem(chatDraftsStorageKey) || "{}"
      ) as Record<string, string>;
      const key = currentChatId || "new-chat";
      if (value) drafts[key] = value;
      else delete drafts[key];
      localStorage.setItem(chatDraftsStorageKey, JSON.stringify(drafts));
    } catch (error) {
      console.warn("Could not save chat draft:", error);
    }
  };

  const handleImageSelection = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const supportedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!supportedTypes.includes(file.type)) {
      setImageError("Choose a PNG, JPEG, or WebP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setImageError("Images must be 5 MB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        setImageError("Could not read the selected image.");
        return;
      }
      setImageAttachment({ dataUrl: reader.result, name: file.name });
      setImageError(null);
    };
    reader.onerror = () => {
      console.error("Could not read image attachment:", reader.error);
      setImageError("Could not read the selected image.");
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      let restoredDraft = "";
      try {
        const drafts = JSON.parse(
          localStorage.getItem(chatDraftsStorageKey) || "{}"
        ) as Record<string, string>;
        restoredDraft = drafts[currentChatId || "new-chat"] || "";
      } catch (error) {
        console.warn("Could not restore chat draft:", error);
      }
      setInputText(restoredDraft);
      if (textareaRef.current) textareaRef.current.style.height = "auto";
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [chatDraftsStorageKey, currentChatId]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('[role="dialog"]')) return;
      if (!(event.metaKey || event.ctrlKey)) return;
      if (event.altKey && event.shiftKey && event.key.toLowerCase() === "n") {
        event.preventDefault();
        onNewChat();
      } else if (event.key.toLowerCase() === "k") {
        event.preventDefault();
        textareaRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [onNewChat]);

  useEffect(() => {
    const conversation = conversationRiverRef.current;
    if (conversation && shouldAutoScrollRef.current) {
      conversation.scrollTop = conversation.scrollHeight;
    }
  }, [messages, currentStreamContent, streamStatus]);

  useEffect(() => {
    shouldAutoScrollRef.current = true;
    const conversation = conversationRiverRef.current;
    if (conversation) conversation.scrollTop = conversation.scrollHeight;
  }, [currentChatId]);

  const handleConversationScroll = () => {
    const conversation = conversationRiverRef.current;
    if (!conversation) return;
    shouldAutoScrollRef.current =
      conversation.scrollHeight - conversation.scrollTop - conversation.clientHeight < 120;
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setDraftText(e.target.value);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(
        textareaRef.current.scrollHeight,
        180
      )}px`;
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if ((!inputText.trim() && !imageAttachment) || isStreaming) return;
    shouldAutoScrollRef.current = true;
    onSendMessage(
      inputText.trim() || "Please analyze this image.",
      undefined,
      { tone, length: responseLength },
      imageAttachment || undefined
    );
    setDraftText("");
    setImageAttachment(null);
    setImageError(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleCopy = (msgId: string, content: string) => {
    navigator.clipboard.writeText(content);
    setCopiedMsgId(msgId);
    setTimeout(() => setCopiedMsgId(null), 2000);
  };

  const handleSaveInstructions = async () => {
    if (!instructionsRef.current) return;
    setSavingInstructions(true);
    setInstructionSaveError(null);
    try {
      await onSaveChatSystemPrompt(instructionsRef.current.value);
      setInstructionsOpen(false);
    } catch (error) {
      console.error("Could not save chat instructions:", error);
      setInstructionSaveError("Could not save instructions. Please try again.");
    } finally {
      setSavingInstructions(false);
    }
  };

  const handleSavePromptTemplate = () => {
    const name = newTemplateName.trim();
    const prompt = inputText.trim();
    if (!name || !prompt) return;
    const template: PromptTemplate = { name, prompt, custom: true };
    const updated = [...promptTemplates.filter((item) => item.custom), template];
    try {
      localStorage.setItem(promptTemplatesStorageKey, JSON.stringify(updated));
      setPromptTemplates([...PROMPT_TEMPLATES, ...updated]);
      setNewTemplateName("");
      setTemplateError(null);
    } catch (error) {
      console.error("Could not save prompt template:", error);
      setTemplateError("Could not save this prompt on your device.");
    }
  };

  const handleDeletePromptTemplate = (name: string) => {
    const updated = promptTemplates.filter(
      (item) => item.custom && item.name !== name
    );
    try {
      localStorage.setItem(promptTemplatesStorageKey, JSON.stringify(updated));
      setPromptTemplates([...PROMPT_TEMPLATES, ...updated]);
      setTemplateError(null);
    } catch (error) {
      console.error("Could not remove prompt template:", error);
      setTemplateError("Could not remove this prompt from your device.");
    }
  };

  const activeModelObj = models.find((m) => m.id === selectedModel) || {
    id: selectedModel,
    name: selectedModel.includes("gpt-oss-120b")
      ? "GPT-OSS 120B (Groq)"
      : selectedModel.split("/").pop() || "GPT-OSS 120B (Groq)",
    description: "Flagship 120B high-capacity reasoning model",
    badge: "Flagship",
  };

  return (
    <div
      className={`ionx-workspace-container min-h-screen flex flex-col w-full pl-0 ${isSidebarOpen ? "lg:pl-64" : "lg:pl-0"}`}
    >
      {/* Top Header - Clean & Minimal, all clutter removed */}
      <header className={`fixed top-0 right-0 h-14 bg-surface-container-lowest z-40 ${isSidebarOpen ? "left-0 lg:left-64" : "left-0 lg:left-0"}`}>
        <div className="h-14 w-full px-space-md flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            {!isSidebarOpen && (
              <button
                onClick={onToggleDesktopSidebar}
                aria-label="Expand sidebar"
                className="hidden lg:flex p-1.5 rounded-md hover:bg-surface-container text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
                title="Expand sidebar"
              >
                <span className="material-symbols-outlined !text-white bg-transparent text-[18px]">
                  dock_to_right
                </span>
              </button>
            )}
            {/* Mobile hamburger menu */}
            <button
              onClick={onOpenMobileSidebar}
              className="lg:hidden p-1.5 rounded-md hover:bg-surface-container text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
              title="Open sidebar"
            >
              <span className="material-symbols-outlined !text-white bg-transparent text-[18px]">menu</span>
            </button>
            {currentChatId && (
              <span className="truncate text-xs font-medium text-on-surface-variant">
                {currentChatTitle}
              </span>
            )}
          </div>

        </div>
      </header>

      {/* Main Container */}
      <main className="w-full pt-14 flex-1 bg-surface-container-lowest ionx-main">
        {/* Conversation River Scroll Area */}
        <div
          ref={conversationRiverRef}
          onScroll={handleConversationScroll}
          className="w-full max-w-4xl mx-auto px-space-md pt-0 flex flex-col gap-5 conversation-river"
        >
          {hasOlderMessages && (
            <button
              type="button"
              onClick={onLoadOlderMessages}
              disabled={loadingOlderMessages}
              className="self-center rounded-md border border-white/10 bg-surface-container px-3 py-1.5 text-xs text-on-surface-variant hover:bg-surface-container-high disabled:opacity-50"
            >
              {loadingOlderMessages ? "Loading older messages..." : "Load older messages"}
            </button>
          )}
          {messages.length === 0 && !isStreaming ? (
            <div className="flex min-h-[min(55vh,32rem)] flex-col items-center justify-center gap-3 text-center">
              <Image
                alt="Ionx Logo"
                className="h-10 w-10 rounded-xl object-contain opacity-90"
                src="/icons/Ionx.png"
                width={40}
                height={40}
                priority
              />
              <div className="space-y-1">
                <h1 className="text-lg font-semibold text-on-surface">What can I help with?</h1>
                <p className="text-sm text-on-surface-variant">Start a new conversation or choose one from your chat history.</p>
              </div>
            </div>
          ) : (
            messages.map((msg, index) => {
              if (msg.role === "user") {
                const attachedImageName = msg.imageName ||
                  msg.content.match(/\[Image attached: ([^\]]+)\]/)?.[1];
                const visibleUserContent = msg.content
                  .replace(/\n\n\[Image attached: [^\]]+\]$/, "")
                  .trim();
                return (
                  <div key={msg.id} className="group flex flex-col items-end w-full gap-1">
                    <div className="flex items-center mb-0.5">
                      <button
                        onClick={() => setDraftText(visibleUserContent)}
                        className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 text-on-surface-variant hover:text-on-surface rounded-md hover:bg-surface-container-high cursor-pointer"
                        title="Edit message"
                      >
                        <span className="material-symbols-outlined !text-white bg-transparent text-[13px]">edit</span>
                      </button>
                    </div>
                    <div className="flex items-start gap-2.5 max-w-2xl">
                      <div className="max-w-full rounded-lg border border-white/10 bg-surface-container-high p-3.5 text-sm leading-relaxed text-on-surface shadow-sm">
                        {msg.imagePreview && (
                          <Image
                            src={msg.imagePreview}
                            alt={`Attached image: ${attachedImageName || "image"}`}
                            width={320}
                            height={240}
                            unoptimized
                            className="mb-2 max-h-60 w-auto max-w-full rounded-md object-contain"
                          />
                        )}
                        {attachedImageName && !msg.imagePreview && (
                          <p className="mb-2 flex items-center gap-1.5 text-xs text-on-surface-variant">
                            <span className="material-symbols-outlined text-[15px]">image</span>
                            {attachedImageName}
                          </p>
                        )}
                        {visibleUserContent}
                      </div>
                      {profileAvatarDataUrl ? (
                        <Image
                          src={profileAvatarDataUrl}
                          alt=""
                          title={profileDisplayName}
                          width={28}
                          height={28}
                          unoptimized
                          className="mt-0.5 h-7 w-7 shrink-0 rounded-md border border-white/10 object-cover shadow-sm"
                        />
                      ) : (
                        <div
                          title={profileDisplayName}
                          className="mt-0.5 flex h-7 w-7 shrink-0 select-none items-center justify-center rounded-md border border-white/10 bg-surface-container-high text-xs font-bold text-primary shadow-sm"
                        >
                          {(profileDisplayName.trim()[0] || "U").toUpperCase()}
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex flex-col items-start w-full gap-3">
                  {/* AI Meta Header */}
                  <div className="flex items-center justify-between w-full">
                    <div className="flex items-center gap-2">
                      <Image
                        alt="Ionx Logo"
                        className="w-5 h-5 rounded-md shadow-sm shrink-0 object-contain"
                        src="/icons/Ionx.png"
                        width={20}
                        height={20}
                      />
                      <span className="text-xs font-semibold text-on-surface tracking-tight">
                        Ionx
                      </span>
                    </div>
                  </div>

                  {/* Web Search Sources - Square-rounded (rounded-lg) */}
                  {msg.sources?.some((source) => source.kind === "image" && source.url.startsWith("https://")) && (
                    <div className="w-full space-y-2">
                      <div className="flex items-center gap-1.5 text-[11px] text-secondary font-medium font-label-mono">
                        <span className="material-symbols-outlined !text-white bg-transparent text-[14px]">image</span>
                        <span>IMAGES FROM THE WEB</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {msg.sources
                          .filter((source) => source.kind === "image" && source.url.startsWith("https://"))
                          .map((source, idx) => (
                            <a
                              key={`${source.url}-${idx}`}
                              href={source.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="group overflow-hidden rounded-lg border border-white/10 bg-surface-container"
                              title={source.snippet || source.title}
                            >
                              <div className="relative aspect-[4/3]">
                                <Image
                                  src={source.url}
                                  alt={source.snippet || source.title || "Web image result"}
                                  fill
                                  unoptimized
                                  sizes="(max-width: 640px) 50vw, 33vw"
                                  className="object-cover"
                                />
                              </div>
                              <span className="block truncate px-2 py-1.5 text-[10px] text-on-surface-variant">
                                {source.title || "View image"}
                              </span>
                            </a>
                          ))}
                      </div>
                    </div>
                  )}

                  {msg.sources?.some((source) => source.kind !== "image") && (
                    <div className="w-full bg-surface-container-low/50 border border-white/5 rounded-lg p-2.5 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] text-secondary font-medium font-label-mono">
                        <span className="material-symbols-outlined !text-white bg-transparent text-[14px]">travel_explore</span>
                        <span>LIVE WEB CITATIONS ({msg.sources.filter((source) => source.kind !== "image").length})</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {msg.sources.filter((source) => source.kind !== "image").map((s, idx) => (
                          <a
                            key={`${s.url}-${idx}`}
                            href={s.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-start justify-between gap-3 rounded-md border border-white/5 bg-surface-container p-2.5 text-xs text-on-surface hover:bg-surface-container-high"
                          >
                            <span className="min-w-0">
                              <span className="block truncate font-medium">{s.title}</span>
                              {s.snippet && (
                                <span className="mt-1 line-clamp-2 block text-[10px] leading-4 text-on-surface-variant">
                                  {s.snippet}
                                </span>
                              )}
                              {typeof s.score === "number" && Number.isFinite(s.score) && (
                                <span className="mt-1 block text-[10px] text-secondary">
                                  Relevance: {Math.round(Math.max(0, Math.min(1, s.score)) * 100)}%
                                </span>
                              )}
                            </span>
                            <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-[12px]">
                              open_in_new
                            </span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Text / Markdown Content */}
                  <div className="flex flex-col gap-2.5 w-full text-sm text-on-surface leading-relaxed">
                    <MarkdownRenderer content={msg.content} />
                  </div>

                  {/* Action Toolbar */}
                  <div className="flex items-center flex-wrap gap-1 pt-1 text-on-surface-variant">
                    <button
                      onClick={() => handleCopy(msg.id, msg.content)}
                      className="flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-surface-container hover:text-on-surface transition-colors text-xs font-label-sm cursor-pointer"
                      title="Copy response"
                    >
                      <span className="material-symbols-outlined !text-white bg-transparent text-[14px]">
                        {copiedMsgId === msg.id ? "check" : "content_copy"}
                      </span>
                      <span>{copiedMsgId === msg.id ? "Copied" : "Copy"}</span>
                    </button>
                    {index === messages.length - 1 &&
                      messages[index - 1]?.role === "user" &&
                      !messages[index - 1]?.content.includes("[Image attached:") && (
                      <button
                        disabled={isStreaming}
                        onClick={() => {
                          const previous = messages[index - 1];
                          if (previous?.role === "user") {
                            onSendMessage(previous.content, msg.id, { tone, length: responseLength });
                          }
                        }}
                        className="flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-surface-container hover:text-on-surface transition-colors text-xs font-label-sm cursor-pointer"
                        title="Regenerate"
                      >
                        <span className="material-symbols-outlined !text-white bg-transparent text-[14px]">refresh</span>
                        <span>Retry</span>
                      </button>
                    )}
                    {index === messages.length - 1 && (
                      <>
                        <button
                          type="button"
                          disabled={isStreaming}
                          onClick={() =>
                            onSendMessage(
                              "Continue your previous response from where it stopped. Avoid repeating content already given.",
                              undefined,
                              { tone, length: responseLength }
                            )
                          }
                          className="flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-xs hover:bg-surface-container hover:text-on-surface disabled:cursor-not-allowed disabled:opacity-40"
                          title="Continue this conversation"
                        >
                          <span className="material-symbols-outlined text-[14px]">more_horiz</span>
                          <span>Continue</span>
                        </button>
                        {messages.length > 1 && (
                          <button
                            type="button"
                            disabled={isStreaming}
                            onClick={() =>
                              onSendMessage(
                                "Summarize the conversation so far with the main decisions, facts, and next steps.",
                                undefined,
                                { tone: "balanced", length: "concise" }
                              )
                            }
                            className="flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-xs hover:bg-surface-container hover:text-on-surface disabled:cursor-not-allowed disabled:opacity-40"
                            title="Summarize the recent conversation"
                          >
                            <span className="material-symbols-outlined text-[14px]">summarize</span>
                            <span>Summarize</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {/* Active Streaming Card */}
          {isStreaming && (
            <div className="flex flex-col items-start w-full gap-3">
              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-2">
                  <Image
                    alt="Ionx Logo"
                    className="w-5 h-5 rounded-md shadow-sm shrink-0 object-contain"
                    src="/icons/Ionx.png"
                    width={20}
                    height={20}
                  />
                  <span className="text-xs font-semibold text-on-surface tracking-tight">
                    Ionx
                  </span>
                </div>
                <span className="font-label-mono text-[10px] text-secondary tracking-wide bg-surface-container/60 border border-white/5 px-2 py-0.5 rounded-md">
                  Streaming tokens...
                </span>
              </div>

              {/* Streaming Status Card */}
              <div className="w-full bg-surface-container-low/70 border border-white/5 p-2 rounded-lg">
                <div className="flex items-center gap-2 text-xs text-on-surface px-1">
                  <span className="material-symbols-outlined !text-white bg-transparent text-[15px]">
                    psychology
                  </span>
                  <span className="font-medium">Live status</span>
                  <span className="font-label-mono text-[10px] text-outline bg-surface-container px-2 py-0.2 rounded-md">
                    {streamStatus.detail || "Generating..."}
                  </span>
                </div>
              </div>

              {/* Streaming Content */}
              {currentStreamSources.length > 0 && (
                <div className="flex flex-wrap gap-2 w-full">
                  {currentStreamSources.map((source) => (
                    <a
                      key={source.url}
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="max-w-full truncate rounded-md border border-white/10 bg-surface-container px-2 py-1 text-xs text-secondary hover:bg-surface-container-high"
                    >
                      {source.title}
                    </a>
                  ))}
                </div>
              )}

              <div className="w-full text-sm text-on-surface leading-relaxed">
                {currentStreamContent ? (
                  <div className="whitespace-pre-wrap break-words">
                    {currentStreamContent}
                    <span className="ml-0.5 inline-block h-4 w-px bg-primary align-middle" />
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-outline py-2">
                    <span className="w-2 h-2 rounded-full bg-primary" />
                    <span>Ionx is synthesizing reasoning...</span>
                  </div>
                )}
              </div>
            </div>
          )}

        </div>

        {/* Floating Fixed Console Dock Container */}
        <div className={`fixed bottom-0 left-0 right-0 z-40 px-space-md pb-space-md pointer-events-none flex flex-col items-center dock-container ${isSidebarOpen ? "lg:left-64" : "lg:left-0"}`}>
          <div className="w-full max-w-3xl pointer-events-auto flex flex-col gap-1">
            {/* Compact prompt box - keeps the app's square-rounded style */}
            <form
              onSubmit={handleSubmit}
              className="w-full bg-surface-container-low/95 border border-white/10 shadow-2xl backdrop-blur-xl rounded-lg p-2 flex items-center gap-2 relative transition-colors focus-within:border-primary/40 focus-within:ring-1 focus-within:ring-primary/20"
              style={{ borderRadius: "8px" }}
            >
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                aria-label="Choose image to analyze"
                onChange={handleImageSelection}
              />
              {imageAttachment && (
                <div className="absolute bottom-full left-0 mb-2 flex items-center gap-2 rounded-lg border border-white/10 bg-surface-container-high p-2 shadow-xl">
                  <Image
                    src={imageAttachment.dataUrl}
                    alt={`Preview of ${imageAttachment.name}`}
                    width={48}
                    height={48}
                    unoptimized
                    className="h-12 w-12 rounded-md object-cover"
                  />
                  <div className="max-w-44">
                    <span className="block truncate text-xs text-on-surface">
                      {imageAttachment.name}
                    </span>
                    <span className="block text-[10px] text-on-surface-variant">
                      Analyzed with Groq vision; image is not stored.
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label="Remove image"
                    onClick={() => setImageAttachment(null)}
                    className="flex h-7 w-7 items-center justify-center rounded-md text-on-surface-variant hover:bg-surface-bright hover:text-on-surface"
                  >
                    <span className="material-symbols-outlined text-[16px]">close</span>
                  </button>
                </div>
              )}
              {toolsMenuOpen && (
                <>
                  <button
                    type="button"
                    aria-label="Close composer tools"
                    className="fixed inset-0 z-40 cursor-default"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setModelDropdownOpen(false);
                    }}
                  />
                  <div className="absolute bottom-full left-0 z-50 mb-2 max-h-[75vh] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-white/10 bg-surface-container-high/95 shadow-2xl backdrop-blur-xl">
                    <div className="border-b border-white/5 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-outline">
                      Composer tools
                    </div>
                    <div className="p-1">
                      <button
                        type="button"
                        aria-pressed={webSearchEnabled}
                        onClick={onToggleWebSearch}
                        className={`flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left transition-colors ${
                          webSearchEnabled
                            ? "bg-primary/10 text-primary"
                            : "text-on-surface hover:bg-surface-bright"
                        }`}
                      >
                        <span className="material-symbols-outlined !text-white bg-transparent text-[17px]">
                          travel_explore
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-medium">Web search</span>
                          <span className="block text-[10px] text-outline">Find real-time information</span>
                        </span>
                        <span
                          className={`h-4 w-7 rounded-full p-0.5 transition-colors ${
                            webSearchEnabled ? "bg-primary" : "bg-surface-bright"
                          }`}
                          aria-hidden="true"
                        >
                          <span
                            className={`block h-3 w-3 rounded-full bg-white ${
                              webSearchEnabled ? "translate-x-3" : ""
                            }`}
                          />
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={memoryEnabled}
                        onClick={onToggleMemory}
                        className={`flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left transition-colors ${
                          memoryEnabled
                            ? "bg-primary/10 text-primary"
                            : "text-on-surface hover:bg-surface-bright"
                        }`}
                      >
                        <span className="material-symbols-outlined !text-white bg-transparent text-[17px]">
                          psychology
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-medium">Memory</span>
                          <span className="block text-[10px] text-outline">Use saved context across chats</span>
                        </span>
                        <span
                          className={`h-4 w-7 rounded-full p-0.5 transition-colors ${
                            memoryEnabled ? "bg-primary" : "bg-surface-bright"
                          }`}
                          aria-hidden="true"
                        >
                          <span
                            className={`block h-3 w-3 rounded-full bg-white ${
                              memoryEnabled ? "translate-x-3" : ""
                            }`}
                          />
                        </span>
                      </button>
                    </div>
                    <div className="border-t border-white/5 p-2">
                      <button
                        type="button"
                        aria-expanded={templatesOpen}
                        onClick={() => setTemplatesOpen((open) => !open)}
                        className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-on-surface hover:bg-surface-bright"
                      >
                        <span className="material-symbols-outlined text-[16px]">edit_note</span>
                        <span className="flex-1 text-xs font-medium">Prompt starters</span>
                        <span className="material-symbols-outlined text-[15px]">
                          {templatesOpen ? "expand_less" : "expand_more"}
                        </span>
                      </button>
                      {templatesOpen && (
                        <div className="mt-1 space-y-0.5">
                          {promptTemplates.map((template) => (
                            <div key={template.name} className="flex items-center">
                              <button
                                type="button"
                                onClick={() => {
                                  setDraftText(template.prompt);
                                  textareaRef.current?.focus();
                                  setToolsMenuOpen(false);
                                }}
                                className="min-w-0 flex-1 truncate rounded-md px-3 py-2 text-left text-xs text-on-surface-variant hover:bg-surface-bright hover:text-on-surface"
                              >
                                {template.name}
                              </button>
                              {template.custom && (
                                <button
                                  type="button"
                                  aria-label={`Delete ${template.name} prompt`}
                                  onClick={() => handleDeletePromptTemplate(template.name)}
                                  className="rounded p-1 text-outline hover:bg-surface-bright hover:text-error"
                                >
                                  <span className="material-symbols-outlined text-[14px]">
                                    delete
                                  </span>
                                </button>
                              )}
                            </div>
                          ))}
                          <div className="mt-2 space-y-1.5 border-t border-white/5 px-2 pt-2">
                            <label className="block text-[10px] text-outline" htmlFor="prompt-template-name">
                              Save current draft as a prompt
                            </label>
                            <div className="flex gap-1.5">
                              <input
                                id="prompt-template-name"
                                value={newTemplateName}
                                onChange={(event) => setNewTemplateName(event.target.value)}
                                maxLength={60}
                                placeholder="Prompt name"
                                className="min-w-0 flex-1 rounded-md border border-white/10 bg-surface-container px-2 py-1.5 text-xs text-on-surface"
                              />
                              <button
                                type="button"
                                onClick={handleSavePromptTemplate}
                                disabled={!newTemplateName.trim() || !inputText.trim()}
                                className="rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-on-primary disabled:opacity-40"
                              >
                                Save
                              </button>
                            </div>
                            {templateError && (
                              <p role="alert" className="text-[10px] text-error">
                                {templateError}
                              </p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2 border-t border-white/5 px-3 py-2.5">
                      <label className="space-y-1 text-[10px] text-outline">
                        Tone
                        <select
                          value={tone}
                          onChange={(event) =>
                            setTone(event.target.value as ResponsePreferences["tone"])
                          }
                          className="w-full rounded-md border border-white/10 bg-surface-container px-2 py-1.5 text-xs text-on-surface"
                        >
                          <option value="balanced">Balanced</option>
                          <option value="professional">Professional</option>
                          <option value="casual">Casual</option>
                          <option value="explanatory">Explanatory</option>
                        </select>
                      </label>
                      <label className="space-y-1 text-[10px] text-outline">
                        Answer length
                        <select
                          value={responseLength}
                          onChange={(event) =>
                            setResponseLength(event.target.value as ResponsePreferences["length"])
                          }
                          className="w-full rounded-md border border-white/10 bg-surface-container px-2 py-1.5 text-xs text-on-surface"
                        >
                          <option value="concise">Concise</option>
                          <option value="balanced">Balanced</option>
                          <option value="detailed">Detailed</option>
                        </select>
                      </label>
                    </div>
                    <div className="border-t border-white/5 p-2">
                      <button
                        type="button"
                        disabled={!currentChatId}
                        aria-expanded={instructionsOpen}
                        onClick={() => {
                          setInstructionsOpen((open) => !open);
                          setInstructionSaveError(null);
                        }}
                        className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-on-surface hover:bg-surface-bright disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <span className="material-symbols-outlined text-[16px]">rule</span>
                        <span className="flex-1 text-xs font-medium">Chat instructions</span>
                        <span className="material-symbols-outlined text-[15px]">
                          {instructionsOpen ? "expand_less" : "expand_more"}
                        </span>
                      </button>
                      {!currentChatId && (
                        <p className="px-2 text-[10px] text-outline">
                          Start a conversation to add chat-specific instructions.
                        </p>
                      )}
                      {instructionsOpen && currentChatId && (
                        <div className="space-y-2 px-2 pb-2">
                          <textarea
                            key={currentChatId}
                            ref={instructionsRef}
                            defaultValue={chatSystemPrompt}
                            maxLength={12000}
                            rows={4}
                            aria-label="Custom instructions for this chat"
                            placeholder="Tell Ionx how to respond in this conversation..."
                            className="w-full resize-y rounded-md border border-white/10 bg-surface-container px-2.5 py-2 text-xs text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
                          />
                          {instructionSaveError && (
                            <p role="alert" className="text-[11px] text-error">
                              {instructionSaveError}
                            </p>
                          )}
                          <button
                            type="button"
                            onClick={handleSaveInstructions}
                            disabled={savingInstructions}
                            className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-on-primary hover:bg-primary-fixed-dim disabled:cursor-wait disabled:opacity-50"
                          >
                            {savingInstructions ? "Saving..." : "Save instructions"}
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="border-t border-white/5 p-1">
                      <button
                        type="button"
                        aria-expanded={modelDropdownOpen}
                        onClick={() => setModelDropdownOpen((open) => !open)}
                        className="flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left text-on-surface hover:bg-surface-bright"
                      >
                        <span className="material-symbols-outlined !text-white bg-transparent text-[17px]">
                          tune
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-medium">Model</span>
                          <span className="block truncate text-[10px] text-outline">{activeModelObj.name}</span>
                        </span>
                        <span className="material-symbols-outlined !text-white bg-transparent text-[16px]">
                          {modelDropdownOpen ? "expand_less" : "expand_more"}
                        </span>
                      </button>
                      {modelDropdownOpen && (
                        <div className="mt-1 max-h-52 space-y-0.5 overflow-y-auto border-t border-white/5 pt-1">
                          {models.map((model) => (
                            <button
                              key={model.id}
                              type="button"
                              onClick={() => {
                                onSelectModel(model.id);
                                setModelDropdownOpen(false);
                                setToolsMenuOpen(false);
                              }}
                              className={`flex w-full items-start justify-between gap-2 rounded-md px-3 py-2 text-left transition-colors ${
                                selectedModel === model.id
                                  ? "bg-primary/15 text-primary"
                                  : "text-on-surface hover:bg-surface-bright"
                              }`}
                            >
                              <span className="min-w-0">
                                <span className="flex items-center gap-2">
                                  <span className="truncate text-xs font-semibold">{model.name}</span>
                                  <span className="shrink-0 rounded border border-primary/30 bg-primary/20 px-1.5 text-[9px] font-bold text-primary">
                                    {model.badge}
                                  </span>
                                </span>
                                <span className="mt-0.5 block truncate text-[10px] text-outline">
                                  {model.description}
                                </span>
                              </span>
                              {selectedModel === model.id && (
                                <span className="material-symbols-outlined !text-white bg-transparent mt-0.5 shrink-0 text-[15px]">
                                  check
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}

              <button
                type="button"
                aria-label="Attach image for analysis"
                onClick={() => imageInputRef.current?.click()}
                disabled={Boolean(imageAttachment) || isStreaming}
                className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface disabled:cursor-not-allowed disabled:opacity-40"
                title="Attach an image (PNG, JPEG, WebP; up to 5 MB)"
              >
                <span className="material-symbols-outlined text-[17px]">image</span>
              </button>
              <button
                type="button"
                aria-label={toolsMenuOpen ? "Close composer tools" : "Open composer tools"}
                aria-expanded={toolsMenuOpen}
                onClick={() => {
                  setToolsMenuOpen((open) => !open);
                  setModelDropdownOpen(false);
                }}
                className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md bg-transparent text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface"
                title="Tools, prompt starters, response style, and model options"
              >
                <LocalIcon
                  icon={toolsMenuOpen ? "x" : "plus"}
                  className="h-4 w-4"
                />
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                value={inputText}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                placeholder="Ask anything or synthesize code..."
                aria-keyshortcuts="Enter Shift+Enter Control+K Meta+K Control+Alt+Shift+N Meta+Alt+Shift+N"
                title="Enter to send · Shift+Enter for a new line · Ctrl/Cmd+K to focus · Ctrl/Cmd+Alt+Shift+N for new chat"
                className="min-h-[30px] w-full resize-none overflow-y-auto bg-transparent px-1 py-1.5 text-sm text-on-surface placeholder:text-outline focus:outline-none max-h-36"
              />

              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStopStreaming}
                  className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md border border-white/20 bg-white/10 text-white hover:bg-white/15"
                  title="Stop generation"
                >
                  <span className="material-symbols-outlined !text-white bg-transparent text-[14px] font-bold">
                    stop
                  </span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!inputText.trim() && !imageAttachment}
                  className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md border border-white/20 bg-white/10 text-white hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-30"
                  title="Send message"
                >
                  <span className="material-symbols-outlined !text-white bg-transparent text-[14px] font-bold">
                    arrow_upward
                  </span>
                </button>
              )}
            </form>
            {imageError && (
              <p role="alert" className="px-2 pt-1 text-xs text-error">
                {imageError}
              </p>
            )}

          </div>
        </div>
      </main>
    </div>
  );
}
