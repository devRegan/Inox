"use client";

import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  ArrowUp,
  BarChart3,
  Brain,
  Check,
  ChevronDown,
  Cpu,
  Download,
  Edit3,
  ExternalLink,
  FileCode,
  FileText,
  Globe,
  ImageIcon,
  Menu,
  Moon,
  MoreHorizontal,
  PanelLeftOpen,
  Paperclip,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Square,
  Sun,
  X,
  Zap,
} from "lucide-react";
import { downloadDocumentPdf } from "@/lib/api";
import { AppTheme, Message, ModelInfo, SourceCitation, StreamStatus } from "@/types";
import MarkdownRenderer from "./MarkdownRenderer";

interface PromptTemplate {
  name: string;
  prompt: string;
  custom?: boolean;
}

const PROMPT_TEMPLATES: PromptTemplate[] = [
  {
    name: "📊 Comprehensive PDF Report",
    prompt: "Generate an in-depth analysis report with structured sections, tables, vector charts, and key takeaways, and export as PDF:",
  },
  {
    name: "⚡ System Architecture & Code",
    prompt: "Architect a production-ready system design with clear database schema, component breakdown, and clean implementation code:",
  },
  {
    name: "🌐 Deep Web Research",
    prompt: "Perform a deep web search on the latest benchmarks, news, and official sources for:",
  },
  {
    name: "🔍 Code Review & Optimization",
    prompt: "Review the following code for bugs, edge cases, latency bottlenecks, and structural improvements:",
  },
  {
    name: "📝 Executive Summary",
    prompt: "Synthesize the following information into an executive summary with a decision matrix and bullet takeaways:",
  },
];

interface ChatAreaProps {
  accountId: string;
  currentChatId: string | null;
  currentChatTitle: string;
  profileDisplayName: string;
  profileAvatarDataUrl: string;
  isSidebarOpen: boolean;
  onToggleDesktopSidebar: () => void;
  messages: Message[];
  hasOlderMessages: boolean;
  loadingOlderMessages: boolean;
  onLoadOlderMessages: () => void;
  models: ModelInfo[];
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
  webSearchEnabled?: boolean;
  onToggleWebSearch?: () => void;
  memoryEnabled?: boolean;
  onToggleMemory?: () => void;
  theme?: AppTheme;
  onToggleTheme?: () => void;
  onSendMessage: (
    text: string,
    retryMessageId?: string,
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

const getModelDisplayName = (model: ModelInfo) => {
  const parameter = model.id.match(/(\d+b)$/i)?.[1];
  return parameter ? `${parameter.toUpperCase()} Groq` : model.name;
};

/* Document Artifact Card for High-Quality PDFs */
function DocumentArtifactCard({
  title,
  content,
  isPdfOnly,
  isDownloading,
  onDownload,
  downloadError,
}: {
  title: string;
  content: string;
  isPdfOnly: boolean;
  isDownloading: boolean;
  onDownload: () => void;
  downloadError?: string | null;
}) {
  const [showMarkdown, setShowMarkdown] = useState(false);

  return (
    <div className="w-full my-3.5 rounded-2xl border border-indigo-500/25 bg-gradient-to-br from-indigo-500/10 via-surface-container to-surface-container-high/90 p-4 sm:p-5 shadow-xl backdrop-blur-xl animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 via-rose-600 to-amber-600 text-white shadow-lg shadow-rose-500/25">
            <FileText className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-rose-500/15 text-rose-400 border border-rose-500/25">
                PDF DOCUMENT
              </span>
              <span className="text-[11px] text-on-surface-variant font-mono">
                WeasyPrint Vector Engine
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-bold text-on-surface truncate">
              {title}
            </h3>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Includes formatted sections, tables, vector charts & styled typography.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isDownloading}
          onClick={onDownload}
          className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 via-primary to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white font-semibold text-xs shadow-lg shadow-indigo-500/25 hover:shadow-indigo-500/40 transition-all cursor-pointer disabled:opacity-50 active:scale-98 shrink-0"
        >
          {isDownloading ? (
            <>
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              <span>Generating PDF...</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              <span>Download PDF</span>
            </>
          )}
        </button>
      </div>

      {downloadError && (
        <div className="mt-3 text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 px-3 py-2 rounded-lg">
          {downloadError}
        </div>
      )}

      {isPdfOnly && (
        <div className="mt-3.5 pt-3 border-t border-outline flex flex-col">
          <button
            type="button"
            onClick={() => setShowMarkdown(!showMarkdown)}
            className="flex items-center gap-1.5 text-xs text-on-surface-variant hover:text-on-surface font-medium cursor-pointer self-start"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                showMarkdown ? "rotate-180" : ""
              }`}
            />
            <span>
              {showMarkdown
                ? "Hide document text preview"
                : "View document text preview"}
            </span>
          </button>
          {showMarkdown && (
            <div className="mt-3 pt-2 text-on-surface">
              <MarkdownRenderer content={content} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface ChatMessageItemProps {
  msg: Message;
  index: number;
  totalMessages: number;
  previousMessage: Message | null;
  profileDisplayName: string;
  profileAvatarDataUrl: string;
  copiedMsgId: string | null;
  downloadingPdfMessageId: string | null;
  pdfDownloadError: { messageId: string; message: string } | null;
  isStreaming: boolean;
  onCopy: (msgId: string, content: string) => void;
  onEditDraft: (content: string) => void;
  onSendMessage: (
    text: string,
    retryMessageId?: string,
    imageAttachment?: { dataUrl: string; name: string }
  ) => void;
  onDownloadPdf: (msg: Message) => void;
}

const ChatMessageItem = memo(function ChatMessageItem({
  msg,
  index,
  totalMessages,
  previousMessage,
  profileDisplayName,
  profileAvatarDataUrl,
  copiedMsgId,
  downloadingPdfMessageId,
  pdfDownloadError,
  isStreaming,
  onCopy,
  onEditDraft,
  onSendMessage,
  onDownloadPdf,
}: ChatMessageItemProps) {
  if (msg.role === "user") {
    const attachedImageName =
      msg.imageName || msg.content.match(/\[Image attached: ([^\]]+)\]/)?.[1];
    const visibleUserContent = msg.content
      .replace(/\n\n\[Image attached: [^\]]+\]$/, "")
      .trim();
    return (
      <div className="group user-message flex flex-col items-end w-full gap-1 animate-fade-in-up">
        <div className="flex items-center mb-0.5">
          <button
            onClick={() => onEditDraft(visibleUserContent)}
            className="opacity-0 group-hover:opacity-100 transition-opacity p-1 text-on-surface-variant hover:text-on-surface rounded-lg hover:bg-surface-container-high cursor-pointer"
            title="Edit message"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="flex items-start gap-2.5 max-w-2xl">
          <div className="chat-message-bubble max-w-full rounded-2xl rounded-tr-sm p-3.5 sm:p-4 text-[14px] leading-relaxed text-on-surface shadow-sm">
            {msg.imagePreview && (
              <Image
                src={msg.imagePreview}
                alt={`Attached image: ${attachedImageName || "image"}`}
                width={320}
                height={240}
                unoptimized
                className="mb-2 max-h-60 w-auto max-w-full rounded-xl object-contain ring-1 ring-white/10"
              />
            )}
            {attachedImageName && !msg.imagePreview && (
              <p className="mb-2 flex items-center gap-1.5 text-xs text-on-surface-variant font-mono">
                <ImageIcon className="w-3.5 h-3.5" />
                {attachedImageName}
              </p>
            )}
            <div className="whitespace-pre-wrap break-words">{visibleUserContent}</div>
          </div>
          {profileAvatarDataUrl ? (
            <Image
              src={profileAvatarDataUrl}
              alt=""
              title={profileDisplayName}
              width={30}
              height={30}
              unoptimized
              className="mt-0.5 h-7 w-7 shrink-0 rounded-xl border border-outline object-cover shadow-sm"
            />
          ) : (
            <div
              title={profileDisplayName}
              className="mt-0.5 flex h-7 w-7 shrink-0 select-none items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-xs font-bold text-primary shadow-sm"
            >
              {(profileDisplayName.trim()[0] || "U").toUpperCase()}
            </div>
          )}
        </div>
      </div>
    );
  }

  const isLast = index === totalMessages - 1;
  const canRetry =
    isLast &&
    previousMessage?.role === "user" &&
    !previousMessage?.content.includes("[Image attached:");
  const hasPdf =
    msg.metadata?.document_pdf === true ||
    msg.metadata?.document_pdf_only === true;
  const isPdfOnly = msg.metadata?.document_pdf_only === true;
  const docTitle = String(msg.metadata?.document_title || "Generated Document");

  return (
    <div className="assistant-message flex flex-col items-start w-full gap-3 animate-fade-in-up">
      {/* AI Meta Header */}
      <div className="flex items-center justify-between w-full">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-tr from-indigo-500/25 to-emerald-500/20 ring-1 ring-white/10 shadow-sm">
            <Image
              alt="Ionx Logo"
              className="w-4 h-4 object-contain"
              src="/icons/Ionx.png"
              width={16}
              height={16}
            />
          </div>
          <span className="text-xs font-bold text-on-surface tracking-tight">
            Ionx
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant">
            Reasoning
          </span>
        </div>
      </div>

      {/* Web Search Sources - Images */}
      {!isPdfOnly &&
        msg.sources?.some(
          (source) => source.kind === "image" && source.url.startsWith("https://")
        ) && (
          <div className="w-full space-y-2">
            <div className="flex items-center gap-1.5 text-xs text-secondary font-medium font-mono">
              <ImageIcon className="w-3.5 h-3.5" />
              <span>IMAGES FROM THE WEB</span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {msg.sources
                .filter(
                  (source) =>
                    source.kind === "image" && source.url.startsWith("https://")
                )
                .map((source, idx) => (
                  <a
                    key={`${source.url}-${idx}`}
                    href={source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group overflow-hidden rounded-xl border border-outline bg-surface-container hover:border-primary/40 transition-all shadow-sm"
                    title={source.snippet || source.title}
                  >
                    <div className="relative aspect-[4/3] bg-surface-container-high">
                      <Image
                        src={source.url}
                        alt={source.snippet || source.title || "Web image result"}
                        fill
                        unoptimized
                        sizes="(max-width: 640px) 50vw, 33vw"
                        className="object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>
                    <span className="block truncate px-2.5 py-1.5 text-[11px] text-on-surface-variant font-medium">
                      {source.title || "View image"}
                    </span>
                  </a>
                ))}
            </div>
          </div>
        )}

      {/* Web Search Sources - Citations */}
      {!isPdfOnly &&
        msg.sources?.some((source) => source.kind !== "image") && (
          <div className="w-full bg-surface-container/60 border border-outline rounded-2xl p-3 space-y-2 backdrop-blur-sm shadow-sm">
            <div className="flex items-center gap-1.5 text-xs text-secondary font-semibold font-mono">
              <Globe className="w-3.5 h-3.5" />
              <span>
                LIVE CITATIONS (
                {msg.sources.filter((source) => source.kind !== "image").length})
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {msg.sources
                .filter((source) => source.kind !== "image")
                .map((s, idx) => (
                  <a
                    key={`${s.url}-${idx}`}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-start justify-between gap-3 rounded-xl border border-outline bg-surface-container-high/50 p-2.5 text-xs text-on-surface hover:bg-surface-container-high hover:border-primary/30 transition-all group"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold group-hover:text-primary transition-colors">
                        {s.title}
                      </span>
                      {s.snippet && (
                        <span className="mt-1 line-clamp-2 block text-[11px] leading-4 text-on-surface-variant">
                          {s.snippet}
                        </span>
                      )}
                      {typeof s.score === "number" && Number.isFinite(s.score) && (
                        <span className="mt-1.5 inline-block text-[10px] font-mono text-secondary">
                          Relevance: {Math.round(Math.max(0, Math.min(1, s.score)) * 100)}%
                        </span>
                      )}
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0 text-on-surface-variant group-hover:text-primary transition-colors mt-0.5" />
                  </a>
                ))}
            </div>
          </div>
        )}

      {/* High-Resolution Document Artifact Card */}
      {hasPdf && (
        <DocumentArtifactCard
          title={docTitle}
          content={msg.content}
          isPdfOnly={isPdfOnly}
          isDownloading={downloadingPdfMessageId === msg.id}
          onDownload={() => onDownloadPdf(msg)}
          downloadError={
            pdfDownloadError?.messageId === msg.id
              ? pdfDownloadError.message
              : null
          }
        />
      )}

      {/* Regular Markdown content if not PDF-only */}
      {!isPdfOnly && (
        <div className="flex flex-col gap-2.5 w-full text-on-surface leading-relaxed">
          <MarkdownRenderer content={msg.content} />
        </div>
      )}

      {/* Action Toolbar */}
      <div className="flex items-center flex-wrap gap-1 pt-1 text-on-surface-variant">
        {!isPdfOnly && (
          <button
            onClick={() => onCopy(msg.id, msg.content)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg hover:bg-surface-container-high hover:text-on-surface transition-all text-xs cursor-pointer active:scale-95"
            title="Copy response"
          >
            {copiedMsgId === msg.id ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-400 font-medium">Copied!</span>
              </>
            ) : (
              <>
                <FileCode className="w-3.5 h-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        )}

        {canRetry && (
          <button
            disabled={isStreaming}
            onClick={() => {
              if (previousMessage?.role === "user") {
                onSendMessage(previousMessage.content, msg.id);
              }
            }}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg hover:bg-surface-container-high hover:text-on-surface transition-all text-xs cursor-pointer active:scale-95"
            title="Regenerate response"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        )}

        {isLast && !isPdfOnly && (
          <>
            <button
              type="button"
              disabled={isStreaming}
              onClick={() =>
                onSendMessage(
                  "Continue your previous response from where it stopped. Avoid repeating content already given."
                )
              }
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg hover:bg-surface-container-high hover:text-on-surface transition-all text-xs cursor-pointer active:scale-95 disabled:opacity-40"
              title="Continue this conversation"
            >
              <MoreHorizontal className="w-3.5 h-3.5" />
              <span>Continue</span>
            </button>
            {totalMessages > 1 && (
              <button
                type="button"
                disabled={isStreaming}
                onClick={() =>
                  onSendMessage(
                    "Summarize the conversation so far with the main decisions, facts, and next steps."
                  )
                }
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg hover:bg-surface-container-high hover:text-on-surface transition-all text-xs cursor-pointer active:scale-95 disabled:opacity-40"
                title="Summarize the recent conversation"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Summarize</span>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
});

export default function ChatArea({
  accountId,
  currentChatId,
  currentChatTitle,
  profileDisplayName,
  profileAvatarDataUrl,
  isSidebarOpen,
  onToggleDesktopSidebar,
  messages,
  hasOlderMessages,
  loadingOlderMessages,
  onLoadOlderMessages,
  models,
  selectedModel,
  onSelectModel,
  webSearchEnabled = true,
  onToggleWebSearch,
  memoryEnabled = true,
  onToggleMemory,
  theme = "dark",
  onToggleTheme,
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
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [downloadingPdfMessageId, setDownloadingPdfMessageId] = useState<string | null>(null);
  const [pdfDownloadError, setPdfDownloadError] = useState<{
    messageId: string;
    message: string;
  } | null>(null);
  const [imageAttachment, setImageAttachment] = useState<{
    dataUrl: string;
    name: string;
  } | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);

  const conversationRiverRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatDraftsStorageKey = `ionx-chat-drafts:${accountId}`;
  const draftSaveTimeoutRef = useRef<number | null>(null);

  const persistDraft = useCallback(
    (value: string, chatId: string | null) => {
      try {
        const drafts = JSON.parse(
          localStorage.getItem(chatDraftsStorageKey) || "{}"
        ) as Record<string, string>;
        const key = chatId || "new-chat";
        if (value.trim()) drafts[key] = value;
        else delete drafts[key];
        localStorage.setItem(chatDraftsStorageKey, JSON.stringify(drafts));
      } catch (error) {
        console.warn("Could not save chat draft:", error);
      }
    },
    [chatDraftsStorageKey]
  );

  const setDraftText = useCallback(
    (value: string) => {
      setInputText(value);
      if (draftSaveTimeoutRef.current !== null) {
        window.clearTimeout(draftSaveTimeoutRef.current);
      }
      draftSaveTimeoutRef.current = window.setTimeout(() => {
        persistDraft(value, currentChatId);
        draftSaveTimeoutRef.current = null;
      }, 250);
    },
    [currentChatId, persistDraft]
  );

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
      setImageError("Could not read the selected image.");
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    return () => {
      if (draftSaveTimeoutRef.current !== null) {
        window.clearTimeout(draftSaveTimeoutRef.current);
      }
    };
  }, []);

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
    const conversation = conversationRiverRef.current;
    if (!conversation || !shouldAutoScrollRef.current) return;
    const frame = window.requestAnimationFrame(() => {
      conversation.scrollTop = conversation.scrollHeight;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [messages, currentStreamContent, streamStatus]);

  useEffect(() => {
    shouldAutoScrollRef.current = true;
    const conversation = conversationRiverRef.current;
    if (!conversation) return;
    const frame = window.requestAnimationFrame(() => {
      conversation.scrollTop = conversation.scrollHeight;
    });
    return () => window.cancelAnimationFrame(frame);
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
        200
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
      imageAttachment || undefined
    );
    if (draftSaveTimeoutRef.current !== null) {
      window.clearTimeout(draftSaveTimeoutRef.current);
      draftSaveTimeoutRef.current = null;
    }
    persistDraft("", currentChatId);
    setInputText("");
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

  const handleCopy = useCallback((msgId: string, content: string) => {
    navigator.clipboard.writeText(content);
    setCopiedMsgId(msgId);
    setTimeout(() => setCopiedMsgId(null), 2000);
  }, []);

  const handleDownloadPdf = useCallback(
    async (message: Message) => {
      if (downloadingPdfMessageId) return;
      const title =
        typeof message.metadata?.document_title === "string"
          ? message.metadata.document_title
          : message.content.match(/^#\s+(.+)$/m)?.[1]?.trim() || "Document";
      setDownloadingPdfMessageId(message.id);
      setPdfDownloadError(null);
      try {
        await downloadDocumentPdf(title, message.content);
      } catch (error) {
        console.error("Could not download chat PDF:", error);
        setPdfDownloadError({
          messageId: message.id,
          message:
            error instanceof Error ? error.message : "Could not generate the PDF.",
        });
      } finally {
        setDownloadingPdfMessageId(null);
      }
    },
    [downloadingPdfMessageId]
  );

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
      className={`h-screen h-[100dvh] flex flex-col w-full pl-0 transition-all duration-300 overflow-hidden relative ${
        isSidebarOpen ? "lg:pl-64" : "lg:pl-0"
      }`}
    >
      {/* Top Floating Glass Header */}
      <header
        className={`fixed top-0 right-0 h-14 backdrop-blur-xl z-40 transition-all duration-300 border-b border-outline ${
          isSidebarOpen ? "left-0 lg:left-64" : "left-0 lg:left-0"
        }`}
      >
        <div className="h-14 w-full px-4 sm:px-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            {!isSidebarOpen && (
              <button
                onClick={onToggleDesktopSidebar}
                aria-label="Expand sidebar"
                className="hidden lg:flex p-1.5 rounded-lg hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-all cursor-pointer"
                title="Expand sidebar"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            )}

            <button
              onClick={onOpenMobileSidebar}
              className="lg:hidden p-1.5 rounded-lg hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-all cursor-pointer"
              title="Open sidebar"
            >
              <Menu className="w-4 h-4" />
            </button>

            {isTemporaryChat ? (
              <div className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-amber-400/10 border border-amber-400/25 text-amber-400 text-xs font-medium">
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Temporary Chat</span>
              </div>
            ) : currentChatId ? (
              <span className="truncate text-xs sm:text-sm font-semibold text-on-surface">
                {currentChatTitle}
              </span>
            ) : (
              <span className="text-xs sm:text-sm font-semibold text-on-surface">
                New Conversation
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isTemporaryChat && (
              <div className="flex items-center gap-2">
                {temporaryChatSaveError && (
                  <span role="alert" className="max-w-48 text-[11px] text-rose-400 truncate">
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
                  className="rounded-xl border border-outline bg-surface-container px-3 py-1.5 text-xs font-semibold text-on-surface hover:bg-surface-container-high disabled:opacity-40 transition-all cursor-pointer"
                >
                  {isSavingTemporaryChat ? "Saving..." : "Save chat"}
                </button>
              </div>
            )}

            {/* Direct Theme Switcher Button */}
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label="Toggle theme"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-outline bg-surface-container/60 hover:bg-surface-container text-on-surface-variant hover:text-on-surface transition-all"
                title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
              >
                {theme === "dark" ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-indigo-400" />
                )}
              </button>
            )}

            <button
              onClick={onNewChat}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-outline bg-surface-container/60 hover:bg-surface-container text-on-surface-variant hover:text-on-surface transition-all"
              title="New Conversation"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="w-full pt-14 flex-1 min-h-0 relative flex flex-col overflow-hidden ionx-main">
        {/* Conversation River Scroll Area */}
        <div
          ref={conversationRiverRef}
          onScroll={handleConversationScroll}
          className="w-full flex-1 min-h-0 overflow-y-auto overscroll-contain conversation-river"
        >
          <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-4 pb-48 flex flex-col gap-6">
          {hasOlderMessages && (
            <button
              type="button"
              onClick={onLoadOlderMessages}
              disabled={loadingOlderMessages}
              className="self-center rounded-full border border-outline bg-surface-container/80 px-4 py-1.5 text-xs font-medium text-on-surface-variant hover:bg-surface-container-high disabled:opacity-50 transition-all cursor-pointer"
            >
              {loadingOlderMessages ? "Loading older messages..." : "Load older history"}
            </button>
          )}

          {/* Empty State Hero - Command Deck */}
          {messages.length === 0 && !isStreaming ? (
            <div className="flex min-h-[min(65vh,36rem)] flex-col items-center justify-center text-center animate-fade-in px-4">
              <div className="relative mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-indigo-500/20 via-primary/20 to-emerald-500/20 ring-1 ring-white/10 shadow-2xl animate-pulse-glow">
                <Image
                  alt="Ionx Logo"
                  className="h-9 w-9 object-contain"
                  src="/icons/Ionx.png"
                  width={36}
                  height={36}
                  priority
                />
              </div>

              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mb-2">
                What will we build today?
              </h1>
              <p className="max-w-md text-xs sm:text-sm text-on-surface-variant mb-8 leading-relaxed">
                Supercharged with Groq reasoning, live Tavily web intelligence, and vector PDF document authoring.
              </p>

              {/* Quick Suggestion Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-xl text-left">
                <button
                  type="button"
                  onClick={() => {
                    setInputText("Generate a comprehensive analysis of Mobile Legends 2026 esports, revenue, and player trends with graphs, charts, tables, and export as PDF.");
                    textareaRef.current?.focus();
                  }}
                  className="group interactive-card p-3.5 rounded-2xl border border-outline bg-surface-container/60 hover:bg-surface-container hover:border-primary/40 transition-all text-xs cursor-pointer shadow-sm"
                >
                  <div className="flex items-center gap-2 font-semibold text-primary mb-1">
                    <BarChart3 className="w-4 h-4 text-indigo-400 group-hover:scale-110 transition-transform" />
                    <span>In-Depth PDF Report</span>
                  </div>
                  <span className="text-on-surface-variant/90 line-clamp-2">
                    Generate an analysis with tables, SVG charts & export to PDF.
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setInputText("Architect a scalable real-time backend with WebSocket pub/sub, PostgreSQL schema, and performance caching:");
                    textareaRef.current?.focus();
                  }}
                  className="group interactive-card p-3.5 rounded-2xl border border-outline bg-surface-container/60 hover:bg-surface-container hover:border-emerald-500/40 transition-all text-xs cursor-pointer shadow-sm"
                >
                  <div className="flex items-center gap-2 font-semibold text-emerald-400 mb-1">
                    <Zap className="w-4 h-4 text-emerald-400 group-hover:scale-110 transition-transform" />
                    <span>System Architecture</span>
                  </div>
                  <span className="text-on-surface-variant/90 line-clamp-2">
                    Design robust database schemas and modular code structures.
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setInputText("Perform a deep live web search on the latest benchmarks and news for Groq and Llama reasoning models:");
                    textareaRef.current?.focus();
                  }}
                  className="group interactive-card p-3.5 rounded-2xl border border-outline bg-surface-container/60 hover:bg-surface-container hover:border-amber-400/40 transition-all text-xs cursor-pointer shadow-sm"
                >
                  <div className="flex items-center gap-2 font-semibold text-amber-400 mb-1">
                    <Globe className="w-4 h-4 text-amber-400 group-hover:scale-110 transition-transform" />
                    <span>Live Web Research</span>
                  </div>
                  <span className="text-on-surface-variant/90 line-clamp-2">
                    Retrieve live citations, data sources, and web images.
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setInputText("Synthesize the key metrics into an executive comparison matrix with bullet takeaways:");
                    textareaRef.current?.focus();
                  }}
                  className="group interactive-card p-3.5 rounded-2xl border border-outline bg-surface-container/60 hover:bg-surface-container hover:border-purple-400/40 transition-all text-xs cursor-pointer shadow-sm"
                >
                  <div className="flex items-center gap-2 font-semibold text-purple-400 mb-1">
                    <FileText className="w-4 h-4 text-purple-400 group-hover:scale-110 transition-transform" />
                    <span>Executive Summary</span>
                  </div>
                  <span className="text-on-surface-variant/90 line-clamp-2">
                    Turn complex data into structured matrices and decision points.
                  </span>
                </button>
              </div>
            </div>
          ) : (
            messages.map((msg, index) => (
              <ChatMessageItem
                key={msg.id}
                msg={msg}
                index={index}
                totalMessages={messages.length}
                previousMessage={index > 0 ? messages[index - 1] : null}
                profileDisplayName={profileDisplayName}
                profileAvatarDataUrl={profileAvatarDataUrl}
                copiedMsgId={copiedMsgId}
                downloadingPdfMessageId={downloadingPdfMessageId}
                pdfDownloadError={pdfDownloadError}
                isStreaming={isStreaming}
                onCopy={handleCopy}
                onEditDraft={setDraftText}
                onSendMessage={onSendMessage}
                onDownloadPdf={handleDownloadPdf}
              />
            ))
          )}

          {/* Active Streaming Card */}
          {isStreaming && (
            <div className="chat-stream-shell flex flex-col items-start w-full gap-3 rounded-2xl p-4.5 animate-fade-in shadow-xl">
              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-2">
                  <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-tr from-indigo-500/25 to-emerald-500/20 ring-1 ring-white/10">
                    <Image
                      alt="Ionx Logo"
                      className="w-4 h-4 object-contain"
                      src="/icons/Ionx.png"
                      width={16}
                      height={16}
                    />
                  </div>
                  <span className="text-xs font-bold text-on-surface">Ionx</span>
                  <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-primary/10 border border-primary/20 text-[11px] font-mono text-primary">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping" />
                    <span>{streamStatus.detail || "Synthesizing reasoning..."}</span>
                  </div>
                </div>
              </div>

              {/* Streaming Content */}
              {currentStreamSources.length > 0 && (
                <div className="flex flex-wrap gap-1.5 w-full">
                  {currentStreamSources.map((source) => (
                    <a
                      key={source.url}
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="max-w-full truncate rounded-lg border border-outline bg-surface-container px-2.5 py-1 text-[11px] text-secondary hover:bg-surface-container-high transition-all"
                    >
                      {source.title}
                    </a>
                  ))}
                </div>
              )}

              <div className="w-full text-[14.5px] text-on-surface leading-relaxed">
                {currentStreamContent ? (
                  <div className="whitespace-pre-wrap break-words">
                    {currentStreamContent}
                    <span className="stream-cursor" />
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-on-surface-variant py-2">
                    <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                    <span>Ionx is processing your request...</span>
                  </div>
                )}
              </div>
            </div>
          )}
          </div>
        </div>

        {/* Floating Command Dock (Chat Input Island) */}
        <div className="fixed bottom-0 right-0 z-30 transition-all duration-300 pointer-events-none p-4 sm:p-6 flex flex-col items-center justify-end" style={{ left: isSidebarOpen ? "16rem" : "0" }}>
          <div className="w-full max-w-3xl pointer-events-auto">
            {/* Image Preview Pill */}
            {imageAttachment && (
              <div className="mb-2 flex items-center justify-between rounded-xl border border-outline bg-surface-container-high/90 p-2 shadow-lg backdrop-blur-md animate-fade-in max-w-sm">
                <div className="flex items-center gap-2 min-w-0">
                  <Image
                    src={imageAttachment.dataUrl}
                    alt={imageAttachment.name}
                    width={36}
                    height={36}
                    unoptimized
                    className="h-9 w-9 rounded-lg object-cover ring-1 ring-white/10"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-on-surface">
                      {imageAttachment.name}
                    </p>
                    <span className="text-[10px] text-on-surface-variant">Image attached</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setImageAttachment(null)}
                  className="p-1 rounded-lg hover:bg-white/10 text-on-surface-variant hover:text-on-surface cursor-pointer"
                  title="Remove image"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {imageError && (
              <div className="mb-2 rounded-xl bg-rose-500/10 border border-rose-500/25 px-3 py-1.5 text-xs text-rose-400">
                {imageError}
              </div>
            )}

            {/* Main Elevated Input Dock Form */}
            <form
              onSubmit={handleSubmit}
              className="dock-form w-full rounded-2xl p-2.5 sm:p-3 flex flex-col gap-2 relative shadow-2xl backdrop-blur-2xl"
            >
              {/* Textarea */}
              <textarea
                ref={textareaRef}
                value={inputText}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                placeholder="Ask Ionx anything, request deep research, or create a styled PDF..."
                rows={1}
                className="w-full bg-transparent px-2 text-[14px] sm:text-[15px] leading-relaxed text-on-surface placeholder:text-on-surface-variant/50 focus:outline-none resize-none max-h-48 overflow-y-auto"
              />

              {/* Dock Control Bar */}
              <div className="flex items-center justify-between pt-1 border-t border-outline/40">
                {/* Left tools: Image attach, Web Search, Memory, Templates */}
                <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
                  {/* File attach button */}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={handleImageSelection}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-all cursor-pointer"
                    title="Attach image (PNG, JPEG, WebP)"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  {/* Web Search Toggle Pill */}
                  {onToggleWebSearch && (
                    <button
                      type="button"
                      onClick={onToggleWebSearch}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                        webSearchEnabled
                          ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shadow-sm shadow-emerald-500/10"
                          : "bg-surface-container-high/40 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"
                      }`}
                      title={webSearchEnabled ? "Live Web Search Active" : "Web Search Disabled"}
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Web Search</span>
                    </button>
                  )}

                  {/* Memory Toggle Pill */}
                  {onToggleMemory && (
                    <button
                      type="button"
                      onClick={onToggleMemory}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                        memoryEnabled
                          ? "bg-purple-500/15 text-purple-400 border border-purple-500/30 shadow-sm shadow-purple-500/10"
                          : "bg-surface-container-high/40 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"
                      }`}
                      title={memoryEnabled ? "Cross-chat Memory Active" : "Memory Disabled"}
                    >
                      <Brain className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Memory</span>
                    </button>
                  )}

                  {/* Prompt Templates Menu */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setTemplatesOpen(!templatesOpen)}
                      className={`flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                        templatesOpen
                          ? "bg-primary/20 text-primary border border-primary/30"
                          : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"
                      }`}
                      title="Prompt suggestions"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                      <span className="hidden md:inline">Prompts</span>
                    </button>

                    {templatesOpen && (
                      <div className="absolute bottom-full left-0 mb-2 w-72 rounded-2xl border border-outline bg-surface-container-highest/95 p-2 shadow-2xl backdrop-blur-2xl z-50 animate-fade-in text-xs">
                        <div className="px-2 py-1.5 text-[11px] font-bold uppercase tracking-wider text-on-surface-variant/70 border-b border-outline mb-1">
                          Quick Prompt Templates
                        </div>
                        <div className="space-y-1">
                          {PROMPT_TEMPLATES.map((tmpl) => (
                            <button
                              key={tmpl.name}
                              type="button"
                              onClick={() => {
                                setDraftText(tmpl.prompt + " ");
                                setTemplatesOpen(false);
                                textareaRef.current?.focus();
                              }}
                              className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-white/10 text-on-surface hover:text-primary transition-all cursor-pointer font-medium"
                            >
                              {tmpl.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right tools: Model Selector + Send/Stop Button */}
                <div className="flex items-center gap-2">
                  {/* Model Selector Popover */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setModelDropdownOpen(!modelDropdownOpen)}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-surface-container-high/60 hover:bg-surface-container-high border border-outline text-xs font-medium text-on-surface transition-all cursor-pointer"
                      title={`Model: ${getModelDisplayName(activeModelObj)}`}
                    >
                      <Cpu className="w-3.5 h-3.5 text-primary" />
                      <span className="max-w-[7rem] sm:max-w-[10rem] truncate font-semibold">
                        {getModelDisplayName(activeModelObj)}
                      </span>
                      <ChevronDown className="w-3 h-3 text-on-surface-variant" />
                    </button>

                    {modelDropdownOpen && (
                      <div className="absolute bottom-full right-0 mb-2 w-64 rounded-2xl border border-outline bg-surface-container-highest/95 p-2 shadow-2xl backdrop-blur-2xl z-50 animate-fade-in text-xs">
                        <div className="px-2 py-1.5 text-[11px] font-bold uppercase tracking-wider text-on-surface-variant/70 border-b border-outline mb-1">
                          Select AI Engine
                        </div>
                        <div className="space-y-1">
                          {models.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                onSelectModel(m.id);
                                setModelDropdownOpen(false);
                              }}
                              className={`w-full text-left p-2 rounded-xl transition-all flex items-center justify-between cursor-pointer ${
                                selectedModel === m.id
                                  ? "bg-primary/15 text-primary font-bold border border-primary/30"
                                  : "hover:bg-white/10 text-on-surface"
                              }`}
                            >
                              <div>
                                <p className="font-semibold">{getModelDisplayName(m)}</p>
                                <p className="text-[10px] text-on-surface-variant">{m.description}</p>
                              </div>
                              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-surface-container border border-outline">
                                {m.speed}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Send or Stop Button */}
                  {isStreaming ? (
                    <button
                      type="button"
                      onClick={onStopStreaming}
                      className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500 hover:bg-rose-400 text-white shadow-md shadow-rose-500/25 transition-all cursor-pointer active:scale-95"
                      title="Stop generation"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!inputText.trim() && !imageAttachment}
                      className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-r from-indigo-600 via-primary to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white shadow-md shadow-indigo-500/25 disabled:opacity-30 disabled:cursor-not-allowed transition-all cursor-pointer active:scale-95"
                      title="Send message"
                    >
                      <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                    </button>
                  )}
                </div>
              </div>
            </form>

            <p className="text-center text-[11px] text-on-surface-variant/60 mt-2 font-mono">
              Ionx AI Workspace • Groq LPU Powered
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
