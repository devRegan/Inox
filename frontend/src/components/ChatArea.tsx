"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Download, LoaderCircle } from "lucide-react";
import LocalIcon from "@/components/LocalIcon";
import { downloadDocumentPdf, generateDocument } from "@/lib/api";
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
  isTemporaryChat: boolean;
  onSaveTemporaryChat: () => void;
  isSavingTemporaryChat: boolean;
  temporaryChatSaveError: string | null;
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

const getModelDisplayName = (model: ModelInfo) => {
  const parameter = model.id.match(/(\d+b)$/i)?.[1];
  return parameter ? `${parameter.toUpperCase()} Groq` : model.name;
};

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
  isTemporaryChat,
  onSaveTemporaryChat,
  isSavingTemporaryChat,
  temporaryChatSaveError,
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
  const [documentModalOpen, setDocumentModalOpen] = useState(false);
  const [documentPrompt, setDocumentPrompt] = useState("");
  const [documentTitle, setDocumentTitle] = useState("Untitled document");
  const [documentContent, setDocumentContent] = useState("");
  const [generatingDocument, setGeneratingDocument] = useState(false);
  const [downloadingDocument, setDownloadingDocument] = useState(false);
  const [documentError, setDocumentError] = useState<string | null>(null);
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

  const handleGenerateDocument = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!documentPrompt.trim() || generatingDocument) return;
    setGeneratingDocument(true);
    setDocumentError(null);
    try {
      const content = await generateDocument(documentPrompt.trim(), selectedModel);
      setDocumentContent(content);
      const title = content.match(/^#\s+(.+)$/m)?.[1]?.trim();
      if (title) setDocumentTitle(title.slice(0, 200));
    } catch (error) {
      console.error("Could not generate document:", error);
      setDocumentError(
        error instanceof Error ? error.message : "Could not generate the document."
      );
    } finally {
      setGeneratingDocument(false);
    }
  };

  const handleDownloadDocument = async () => {
    if (!documentContent.trim() || !documentTitle.trim() || downloadingDocument) return;
    setDownloadingDocument(true);
    setDocumentError(null);
    try {
      await downloadDocumentPdf(documentTitle.trim(), documentContent);
    } catch (error) {
      console.error("Could not download document PDF:", error);
      setDocumentError(
        error instanceof Error ? error.message : "Could not generate the PDF."
      );
    } finally {
      setDownloadingDocument(false);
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
    name: selectedModel.match(/(\d+b)$/i)?.[1]
      ? `${selectedModel.match(/(\d+b)$/i)?.[1].toUpperCase()} Groq`
      : selectedModel.split("/").pop() || "120B Groq",
    description: "Deep reasoning",
    badge: "Flagship",
    speed: "Ultra Fast",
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
            {isTemporaryChat ? (
              <span className="truncate text-xs font-medium text-on-surface-variant">
                Temporary chat
              </span>
            ) : currentChatId ? (
              <span className="truncate text-xs font-medium text-on-surface-variant">
                {currentChatTitle}
              </span>
            ) : null}
          </div>
          {isTemporaryChat ? (
            <div className="flex items-center gap-2">
              {temporaryChatSaveError && (
                <span role="alert" className="max-w-56 text-[10px] text-error">
                  {temporaryChatSaveError}
                </span>
              )}
              <button
                type="button"
                onClick={onSaveTemporaryChat}
                disabled={
                  isSavingTemporaryChat ||
                  isStreaming ||
                  !messages.some((message) => message.role === "user")
                }
                className="rounded-md border border-white/10 bg-surface-container px-2.5 py-1.5 text-xs font-medium text-on-surface hover:bg-surface-container-high disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isSavingTemporaryChat ? "Saving..." : "Save chat"}
              </button>
            </div>
          ) : null}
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
                <p className="text-sm text-on-surface-variant">
                  {isTemporaryChat
                    ? "This chat is temporary and will not be saved unless you choose Save chat."
                    : "Start a new conversation or choose one from your chat history."}
                </p>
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
        <div className={`fixed bottom-0 left-0 right-0 z-40 px-space-md pb-space-lg pointer-events-none flex flex-col items-center dock-container ${isSidebarOpen ? "lg:left-64" : "lg:left-0"}`}>
          <div className="w-full max-w-3xl pointer-events-auto flex flex-col gap-1">
            {/* Compact prompt box - keeps the app's square-rounded style */}
            <form
              onSubmit={handleSubmit}
              className="w-full bg-surface-container-low/95 border border-white/10 shadow-2xl backdrop-blur-xl rounded-lg p-2 flex items-center gap-2 relative transition-colors focus-within:border-white/30 focus-within:ring-1 focus-within:ring-white/10"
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
                    }}
                  />
                  <div className="absolute bottom-full left-0 z-50 mb-2 max-h-[75vh] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-white/10 bg-surface-container-high/95 shadow-2xl backdrop-blur-xl">
                    <div className="border-b border-white/5 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-outline">
                      Tools
                    </div>
                    <div className="p-1">
                      <button
                        type="button"
                        onClick={() => {
                          setDocumentPrompt(inputText);
                          setDocumentContent("");
                          setDocumentTitle("Untitled document");
                          setDocumentError(null);
                          setDocumentModalOpen(true);
                          setToolsMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left text-on-surface hover:bg-surface-bright"
                      >
                        <span className="material-symbols-outlined text-[18px]">description</span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-medium">Create PDF document</span>
                          <span className="block text-[10px] text-outline">Generate, preview, and download</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={webSearchEnabled}
                        onClick={onToggleWebSearch}
                        className={`flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left transition-colors ${
                          webSearchEnabled
                            ? "bg-white/10 text-on-surface"
                            : "text-on-surface hover:bg-surface-bright"
                        }`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-medium">Web search</span>
                          <span className="block text-[10px] text-outline">Find real-time information</span>
                        </span>
                        {webSearchEnabled && (
                          <span className="material-symbols-outlined shrink-0 text-[15px] text-on-surface">
                            check
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        aria-pressed={memoryEnabled}
                        onClick={onToggleMemory}
                        className={`flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left transition-colors ${
                          memoryEnabled
                            ? "bg-white/10 text-on-surface"
                            : "text-on-surface hover:bg-surface-bright"
                        }`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-medium">Memory</span>
                          <span className="block text-[10px] text-outline">Use saved context across chats</span>
                        </span>
                        {memoryEnabled && (
                          <span className="material-symbols-outlined shrink-0 text-[15px] text-on-surface">
                            check
                          </span>
                        )}
                      </button>
                    </div>
                    <div className="border-t border-white/5 p-2">
                      <button
                        type="button"
                        aria-expanded={templatesOpen}
                        onClick={() => setTemplatesOpen((open) => !open)}
                        className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-on-surface hover:bg-surface-bright"
                      >
                        <span className="text-xs font-medium">Prompt starters</span>
                        <span className="text-[10px] text-on-surface-variant">
                          {templatesOpen ? "Hide" : "Choose"}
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
                                  className="rounded px-2 py-1 text-[10px] text-on-surface-variant hover:bg-surface-bright hover:text-on-surface"
                                >
                                  Remove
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
                                className="rounded-md border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-on-surface hover:bg-white/15 disabled:opacity-40"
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
                          className="w-full rounded-md border border-white/10 bg-surface-container px-2 py-1.5 text-xs text-on-surface focus:border-white/40 focus:outline-none"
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
                          className="w-full rounded-md border border-white/10 bg-surface-container px-2 py-1.5 text-xs text-on-surface focus:border-white/40 focus:outline-none"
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
                        <span className="flex-1 text-xs font-medium">Chat instructions</span>
                        <span className="text-[10px] text-on-surface-variant">
                          {instructionsOpen ? "Hide" : "Edit"}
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
                            className="w-full resize-y rounded-md border border-white/10 bg-surface-container px-2.5 py-2 text-xs text-on-surface placeholder:text-outline focus:border-white/40 focus:outline-none"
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
                            className="rounded-md border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-on-surface hover:bg-white/15 disabled:cursor-wait disabled:opacity-50"
                          >
                            {savingInstructions ? "Saving..." : "Save instructions"}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}

              {modelDropdownOpen && (
                <>
                  <button
                    type="button"
                    aria-label="Close model selection"
                    className="fixed inset-0 z-40 cursor-default"
                    onClick={() => setModelDropdownOpen(false)}
                  />
                  <div className="absolute bottom-full right-0 z-50 mb-2 max-h-[min(24rem,75vh)] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-white/10 bg-surface-container-high/95 p-1 shadow-2xl backdrop-blur-xl">
                    {models.map((model) => (
                      <button
                        key={model.id}
                        type="button"
                        onClick={() => {
                          onSelectModel(model.id);
                          setModelDropdownOpen(false);
                        }}
                        className={`flex w-full items-start justify-between gap-2 rounded-md px-3 py-2 text-left transition-colors ${
                          selectedModel === model.id
                            ? "bg-white/10 text-on-surface"
                            : "text-on-surface hover:bg-surface-bright"
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-xs font-semibold">
                              {getModelDisplayName(model)}
                            </span>
                          </span>
                          <span className="mt-0.5 block truncate text-[10px] text-on-surface/70">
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
                className={`flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md transition-colors ${
                  toolsMenuOpen
                    ? "bg-white/10 text-on-surface"
                    : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
                }`}
                title="Tools, prompt starters, response style, and chat instructions"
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
                className="min-h-[30px] min-w-0 flex-1 resize-none overflow-y-auto bg-transparent px-1 py-1.5 text-sm text-on-surface placeholder:text-outline focus:outline-none max-h-36"
              />

              <button
                type="button"
                aria-label={`Select model, currently ${getModelDisplayName(activeModelObj)}`}
                aria-expanded={modelDropdownOpen}
                onClick={() => {
                  setModelDropdownOpen((open) => !open);
                  setToolsMenuOpen(false);
                }}
                className="flex h-[30px] max-w-[8rem] shrink-0 items-center gap-1.5 rounded-md bg-surface-container-high px-2 text-on-surface-variant hover:bg-surface-bright hover:text-on-surface sm:max-w-[10rem]"
                title={`Model: ${getModelDisplayName(activeModelObj)}`}
              >
                <span className="truncate text-xs font-medium text-on-surface">
                  {getModelDisplayName(activeModelObj)}
                </span>
                <span className="material-symbols-outlined shrink-0 text-[15px]">
                  {modelDropdownOpen ? "expand_less" : "expand_more"}
                </span>
              </button>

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
      {documentModalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-3 sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !generatingDocument && !downloadingDocument) {
              setDocumentModalOpen(false);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-document-title"
            className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-white/10 bg-surface-container-lowest shadow-2xl"
          >
            <header className="flex items-center justify-between border-b border-white/10 px-4 py-3 sm:px-6">
              <div>
                <h2 id="create-document-title" className="text-base font-semibold text-on-surface">
                  Create a PDF document
                </h2>
                <p className="mt-0.5 text-xs text-on-surface-variant">
                  Describe the document and Ionx will draft it for you.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close document creator"
                disabled={generatingDocument || downloadingDocument}
                onClick={() => setDocumentModalOpen(false)}
                className="rounded-md p-1.5 text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface disabled:opacity-40"
              >
                <LocalIcon icon="x" className="h-4 w-4" />
              </button>
            </header>
            <div className="overflow-y-auto px-4 py-4 sm:px-6">
              <form onSubmit={(event) => void handleGenerateDocument(event)} className="space-y-3">
                <label className="block space-y-1.5 text-xs font-medium text-on-surface">
                  What should the document be about?
                  <textarea
                    value={documentPrompt}
                    onChange={(event) => setDocumentPrompt(event.target.value)}
                    maxLength={12000}
                    rows={4}
                    placeholder="Example: Write a concise project proposal for a community garden, including goals, timeline, budget assumptions, and next steps."
                    className="w-full resize-y rounded-md border border-white/10 bg-surface-container px-3 py-2 text-sm font-normal text-on-surface placeholder:text-outline focus:border-white/30 focus:outline-none"
                  />
                </label>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-outline">
                    Uses {getModelDisplayName(activeModelObj)}. Generated drafts are not saved to chat history.
                  </p>
                  <button
                    type="submit"
                    disabled={generatingDocument || !documentPrompt.trim()}
                    className="flex items-center gap-2 rounded-md border border-white/15 bg-white/10 px-3 py-2 text-xs font-medium text-on-surface hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {generatingDocument && (
                      <LoaderCircle aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                    )}
                    {generatingDocument ? "Generating..." : documentContent ? "Regenerate draft" : "Generate draft"}
                  </button>
                </div>
              </form>
              {documentError && (
                <p role="alert" className="mt-3 rounded-md border border-error/30 bg-error/10 px-3 py-2 text-xs text-error">
                  {documentError}
                </p>
              )}
              {documentContent && (
                <section className="mt-5 space-y-3 border-t border-white/10 pt-4">
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="min-w-0 flex-1 space-y-1.5 text-xs font-medium text-on-surface">
                      PDF filename
                      <input
                        value={documentTitle}
                        onChange={(event) => setDocumentTitle(event.target.value)}
                        maxLength={200}
                        className="w-full rounded-md border border-white/10 bg-surface-container px-3 py-2 text-sm font-normal text-on-surface focus:border-white/30 focus:outline-none"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleDownloadDocument()}
                      disabled={downloadingDocument || !documentTitle.trim()}
                      className="flex shrink-0 items-center gap-2 rounded-md border border-white/15 bg-white/10 px-3 py-2 text-xs font-medium text-on-surface hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {downloadingDocument ? (
                        <LoaderCircle aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download aria-hidden="true" className="h-3.5 w-3.5" />
                      )}
                      {downloadingDocument ? "Preparing PDF..." : "Download PDF"}
                    </button>
                  </div>
                  <div className="max-h-[42vh] overflow-y-auto rounded-lg border border-white/10 bg-surface-container p-4 sm:p-6">
                    <MarkdownRenderer content={documentContent} />
                  </div>
                </section>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
