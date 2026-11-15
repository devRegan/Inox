"use client";

import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Download } from "lucide-react";
import LocalIcon from "@/components/LocalIcon";
import { downloadDocumentPdf } from "@/lib/api";
import { Message, ModelInfo, SourceCitation, StreamStatus } from "@/types";
import MarkdownRenderer from "./MarkdownRenderer";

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
      <div className="group chat-message-shell user-message flex flex-col items-end w-full gap-1">
        <div className="flex items-center mb-0.5">
          <button
            onClick={() => onEditDraft(visibleUserContent)}
            className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 text-on-surface-variant hover:text-on-surface rounded-md hover:bg-surface-container-high cursor-pointer"
            title="Edit message"
          >
            <span className="material-symbols-outlined !text-white bg-transparent text-[13px]">
              edit
            </span>
          </button>
        </div>
        <div className="flex items-start gap-2.5 max-w-2xl">
          <div className="chat-message-bubble max-w-full rounded-lg border border-white/10 bg-surface-container-high p-3.5 text-sm leading-relaxed text-on-surface shadow-sm">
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

  const isLast = index === totalMessages - 1;
  const canRetry =
    isLast &&
    previousMessage?.role === "user" &&
    !previousMessage?.content.includes("[Image attached:");

  return (
    <div className="chat-message-shell assistant-message flex flex-col items-start w-full gap-3">
      {/* AI Meta Header */}
      {msg.metadata?.document_pdf_only !== true && (
        <div className="chat-message-header flex items-center justify-between w-full">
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
      )}

      {/* Web Search Sources - Images */}
      {msg.metadata?.document_pdf_only !== true && msg.sources?.some(
        (source) => source.kind === "image" && source.url.startsWith("https://")
      ) && (
        <div className="chat-source-grid w-full space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] text-secondary font-medium font-label-mono">
            <span className="material-symbols-outlined !text-white bg-transparent text-[14px]">
              image
            </span>
            <span>IMAGES FROM THE WEB</span>
          </div>
          <div className="chat-source-grid grid grid-cols-2 gap-2 sm:grid-cols-3">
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
                  className="chat-source-card group overflow-hidden rounded-lg border border-white/10 bg-surface-container"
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

      {/* Web Search Sources - Citations */}
      {msg.metadata?.document_pdf_only !== true && msg.sources?.some((source) => source.kind !== "image") && (
        <div className="chat-source-grid w-full bg-surface-container-low/50 border border-white/5 rounded-lg p-2.5 space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] text-secondary font-medium font-label-mono">
            <span className="material-symbols-outlined !text-white bg-transparent text-[14px]">
              travel_explore
            </span>
            <span>
              LIVE WEB CITATIONS (
              {msg.sources.filter((source) => source.kind !== "image").length})
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {msg.sources
              .filter((source) => source.kind !== "image")
              .map((s, idx) => (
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
                  <span
                    aria-hidden="true"
                    className="material-symbols-outlined shrink-0 text-[12px]"
                  >
                    open_in_new
                  </span>
                </a>
              ))}
          </div>
        </div>
      )}

      {/* Text / Markdown Content */}
      {msg.metadata?.document_pdf_only === true ? (
        <div className="flex w-full items-center gap-2 text-sm text-on-surface-variant">
          <span aria-hidden="true" className="material-symbols-outlined text-primary">picture_as_pdf</span>
          <span>{String(msg.metadata.document_title || "PDF document")}</span>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5 w-full text-sm text-on-surface leading-relaxed">
          <MarkdownRenderer content={msg.content} />
        </div>
      )}

      {/* Action Toolbar */}
      <div className="flex items-center flex-wrap gap-1 pt-1 text-on-surface-variant">
        {msg.metadata?.document_pdf_only !== true && (
          <>
            <button
          onClick={() => onCopy(msg.id, msg.content)}
          className="flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-surface-container hover:text-on-surface transition-colors text-xs font-label-sm cursor-pointer"
          title="Copy response"
        >
          <span className="material-symbols-outlined !text-white bg-transparent text-[14px]">
            {copiedMsgId === msg.id ? "check" : "content_copy"}
          </span>
          <span>{copiedMsgId === msg.id ? "Copied" : "Copy"}</span>
        </button>

            {canRetry && (
              <button
            disabled={isStreaming}
            onClick={() => {
              if (previousMessage?.role === "user") {
                onSendMessage(previousMessage.content, msg.id);
              }
            }}
            className="flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-surface-container hover:text-on-surface transition-colors text-xs font-label-sm cursor-pointer"
            title="Regenerate"
          >
            <span className="material-symbols-outlined !text-white bg-transparent text-[14px]">
              refresh
            </span>
            <span>Retry</span>
          </button>
        )}

        {isLast && (
          <>
            <button
              type="button"
              disabled={isStreaming}
              onClick={() =>
                onSendMessage(
                  "Continue your previous response from where it stopped. Avoid repeating content already given."
                )
              }
              className="flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-xs hover:bg-surface-container hover:text-on-surface disabled:cursor-not-allowed disabled:opacity-40"
              title="Continue this conversation"
            >
              <span className="material-symbols-outlined text-[14px]">more_horiz</span>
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
                className="flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-xs hover:bg-surface-container hover:text-on-surface disabled:cursor-not-allowed disabled:opacity-40"
                title="Summarize the recent conversation"
              >
                <span className="material-symbols-outlined text-[14px]">summarize</span>
                <span>Summarize</span>
              </button>
            )}
          </>
            )}
          </>
        )}

        {msg.metadata?.document_pdf === true && (
          <>
            <button
              type="button"
              disabled={downloadingPdfMessageId !== null}
              onClick={() => void onDownloadPdf(msg)}
              className="flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-xs text-primary hover:bg-surface-container hover:text-on-surface disabled:cursor-not-allowed disabled:opacity-40"
              title="Download this document as a PDF"
            >
              <Download aria-hidden="true" className="h-3.5 w-3.5" />
              <span>
                {downloadingPdfMessageId === msg.id
                  ? "Preparing PDF..."
                  : "Download PDF"}
              </span>
            </button>
            {pdfDownloadError?.messageId === msg.id && (
              <span role="alert" className="basis-full px-2 text-xs text-error">
                {pdfDownloadError.message}
              </span>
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
  const [fileUploadMenuOpen, setFileUploadMenuOpen] = useState(false);
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [downloadingPdfMessageId, setDownloadingPdfMessageId] = useState<string | null>(null);
  const [pdfDownloadError, setPdfDownloadError] = useState<{
    messageId: string;
    message: string;
  } | null>(null);
  const conversationRiverRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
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

  useEffect(() => {
    if (!currentChatId && messages.length === 0) {
      textareaRef.current?.focus();
    }
  }, [currentChatId, messages.length]);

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
    if (!inputText.trim() || isStreaming) return;
    shouldAutoScrollRef.current = true;
    onSendMessage(inputText.trim());
    if (draftSaveTimeoutRef.current !== null) {
      window.clearTimeout(draftSaveTimeoutRef.current);
      draftSaveTimeoutRef.current = null;
    }
    persistDraft("", currentChatId);
    setInputText("");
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
          : message.content.match(/^#\s+(.+)$/m)?.[1]?.trim() || "Chat document";
      setDownloadingPdfMessageId(message.id);
      setPdfDownloadError(null);
      try {
        await downloadDocumentPdf(title, message.content);
      } catch (error) {
        console.error("Could not download chat PDF:", error);
        setPdfDownloadError({
          messageId: message.id,
          message: error instanceof Error ? error.message : "Could not generate the PDF.",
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
            <div className="chat-stream-shell flex flex-col items-start w-full gap-3">
              {streamStatus.stage !== "pdf_generating" && (
                <>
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
                </>
              )}

              {/* Streaming Content */}
              {streamStatus.stage !== "pdf_generating" && currentStreamSources.length > 0 && (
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

              {streamStatus.stage === "pdf_generating" ? (
                <div className="flex items-center gap-2 text-sm text-on-surface-variant">
                  <span aria-hidden="true" className="material-symbols-outlined text-primary">picture_as_pdf</span>
                  <span>Preparing your PDF...</span>
                </div>
              ) : (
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
              )}
            </div>
          )}

        </div>

        {/* Floating Fixed Console Dock Container */}
        <div className={`fixed bottom-0 left-0 right-0 z-40 px-space-md pb-space-lg pointer-events-none flex flex-col items-center dock-container ${isSidebarOpen ? "lg:left-64" : "lg:left-0"}`}>
          <div className="w-full max-w-3xl pointer-events-auto flex flex-col gap-1">
            {/* Compact prompt box - keeps the app's square-rounded style */}
            <form
              onSubmit={handleSubmit}
              className="dock-form w-full bg-surface-container-low/95 border border-white/10 shadow-2xl backdrop-blur-xl rounded-lg p-2 flex items-center gap-2 relative transition-colors focus-within:border-white/30 focus-within:ring-1 focus-within:ring-white/10"
              style={{ borderRadius: "14px" }}
            >
              {fileUploadMenuOpen && (
                <div className="absolute bottom-full left-0 z-50 mb-2 w-64 rounded-lg border border-white/10 bg-surface-container-high p-3 shadow-2xl">
                  <button
                    type="button"
                    disabled
                    className="flex w-full cursor-not-allowed items-center gap-3 rounded-md px-2 py-2 text-left opacity-60"
                    title="File uploads are not available yet."
                  >
                    <span className="material-symbols-outlined text-[18px]">attach_file</span>
                    <span>
                      <span className="block text-xs font-medium">File upload</span>
                      <span className="block text-[10px] text-outline">Coming soon</span>
                    </span>
                  </button>
                </div>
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
                aria-label={fileUploadMenuOpen ? "Close file upload menu" : "Open file upload menu"}
                aria-expanded={fileUploadMenuOpen}
                onClick={() => {
                  setFileUploadMenuOpen((open) => !open);
                  setModelDropdownOpen(false);
                }}
                className={`chat-ghost-button flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md transition-colors ${
                  fileUploadMenuOpen
                    ? "bg-white/10 text-on-surface"
                    : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
                }`}
                title="File upload (coming soon)"
              >
                <LocalIcon
                  icon={fileUploadMenuOpen ? "x" : "plus"}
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
                  setFileUploadMenuOpen(false);
                }}
                className="model-picker-button flex h-[30px] max-w-[8rem] shrink-0 items-center gap-1.5 rounded-md bg-surface-container-high px-2 text-on-surface-variant hover:bg-surface-bright hover:text-on-surface sm:max-w-[10rem]"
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
                  className="chat-submit-button flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md border border-white/20 bg-white/10 text-white hover:bg-white/15"
                  title="Stop generation"
                >
                  <span className="material-symbols-outlined !text-white bg-transparent text-[14px] font-bold">
                    stop
                  </span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!inputText.trim()}
                  className="chat-submit-button flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md border border-white/20 bg-white/10 text-white hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-30"
                  title="Send message"
                >
                  <span className="material-symbols-outlined !text-white bg-transparent text-[14px] font-bold">
                    arrow_upward
                  </span>
                </button>
              )}
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
