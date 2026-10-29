"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Plus, X } from "lucide-react";
import { Message, ModelInfo, SourceCitation, StreamStatus } from "@/types";
import MarkdownRenderer from "./MarkdownRenderer";

interface ChatAreaProps {
  currentChatId: string | null;
  currentChatTitle: string;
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
  onSendMessage: (text: string, retryMessageId?: string) => void;
  onOpenMobileSidebar: () => void;
  isCreatingChat: boolean;
  chatCreationError: string | null;
  isStreaming: boolean;
  streamStatus: StreamStatus;
  currentStreamContent: string;
  currentStreamSources: SourceCitation[];
  onStopStreaming: () => void;
}

export default function ChatArea({
  currentChatId,
  currentChatTitle,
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
  onOpenMobileSidebar,
  isCreatingChat,
  chatCreationError,
  isStreaming,
  streamStatus,
  currentStreamContent,
  currentStreamSources,
  onStopStreaming,
}: ChatAreaProps) {
  const [inputText, setInputText] = useState("");
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const conversationRiverRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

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
    setInputText(e.target.value);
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
    if (!inputText.trim() || isStreaming || isCreatingChat) return;
    shouldAutoScrollRef.current = true;
    onSendMessage(inputText.trim());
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

  const handleCopy = (msgId: string, content: string) => {
    navigator.clipboard.writeText(content);
    setCopiedMsgId(msgId);
    setTimeout(() => setCopiedMsgId(null), 2000);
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
      className={`ionx-workspace-container min-h-screen flex flex-col w-full pl-0 transition-[padding] duration-200 ${isSidebarOpen ? "lg:pl-64" : "lg:pl-0"}`}
    >
      {/* Top Header - Clean & Minimal, all clutter removed */}
      <header className={`fixed top-0 right-0 h-14 bg-surface-container-lowest z-40 transition-[left] duration-200 ${isSidebarOpen ? "left-0 lg:left-64" : "left-0 lg:left-0"}`}>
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
          {chatCreationError && (
            <div role="alert" className="rounded-lg border border-error/30 bg-error-container/20 px-4 py-3 text-sm text-error">
              {chatCreationError}
            </div>
          )}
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
                src="/ionx-logo.png"
                width={40}
                height={40}
                priority
              />
              <div className="space-y-1">
                <h1 className="text-lg font-semibold text-on-surface">What can I help with?</h1>
                <p className="text-sm text-on-surface-variant">Start a new conversation or choose one from your chat history.</p>
              </div>
              {isCreatingChat && (
                <span className="text-xs text-outline" role="status">Creating your new chat...</span>
              )}
            </div>
          ) : (
            messages.map((msg, index) => {
              if (msg.role === "user") {
                return (
                  <div key={msg.id} className="group flex flex-col items-end w-full gap-1">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="font-label-mono text-[11px] text-outline">
                        {new Date(msg.created_at).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      <button
                        onClick={() => setInputText(msg.content)}
                        className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 text-on-surface-variant hover:text-on-surface rounded-md hover:bg-surface-container-high cursor-pointer"
                        title="Edit message"
                      >
                        <span className="material-symbols-outlined !text-white bg-transparent text-[13px]">edit</span>
                      </button>
                    </div>
                    <div className="flex items-start gap-2.5 max-w-2xl">
                      <div className="bg-zinc-800/80 border border-white/10 text-on-surface p-3.5 rounded-lg shadow-sm leading-relaxed text-sm font-body-md backdrop-blur-sm">
                        {msg.content}
                      </div>
                      {/* Single Clean Regan Dev Monogram Avatar */}
                      <div className="w-7 h-7 rounded-md bg-surface-container-high border border-white/10 flex items-center justify-center text-primary font-bold text-xs shrink-0 shadow-sm mt-0.5 select-none">
                        R
                      </div>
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
                        src="/ionx-logo.png"
                        width={20}
                        height={20}
                      />
                      <span className="text-xs font-semibold text-on-surface tracking-tight">
                        Ionx
                      </span>
                    </div>
                    <span className="font-label-mono text-[10px] text-outline bg-surface-container/60 border border-white/5 px-2 py-0.5 rounded-md">
                      {typeof msg.metadata?.model === "string"
                        ? msg.metadata.model.split("/").pop()
                        : "Assistant"}
                    </span>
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
                                  className="object-cover transition-transform group-hover:scale-105"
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
                            key={idx}
                            href={s.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 rounded-md bg-surface-container hover:bg-surface-container-high border border-white/5 text-xs text-on-surface flex items-center justify-between group transition-colors"
                          >
                            <span className="truncate pr-2 font-body-sm text-xs">{s.title}</span>
                            <span className="material-symbols-outlined !text-white bg-transparent text-[12px] shrink-0">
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
                    <button
                      onClick={() => {
                        const previous = messages[index - 1];
                        if (previous?.role === "user") {
                          onSendMessage(previous.content, msg.id);
                        }
                      }}
                      className="flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-surface-container hover:text-on-surface transition-colors text-xs font-label-sm cursor-pointer"
                      title="Regenerate"
                    >
                      <span className="material-symbols-outlined !text-white bg-transparent text-[14px]">refresh</span>
                      <span>Retry</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}

          {/* Active Streaming Card */}
          {isStreaming && (
            <div className="flex flex-col items-start w-full gap-3 animate-in fade-in">
              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-2">
                  <Image
                    alt="Ionx Logo"
                    className="w-5 h-5 rounded-md shadow-sm shrink-0 object-contain animate-pulse"
                    src="/ionx-logo.png"
                    width={20}
                    height={20}
                  />
                  <span className="text-xs font-semibold text-on-surface tracking-tight">
                    Ionx
                  </span>
                </div>
                <span className="font-label-mono text-[10px] text-secondary tracking-wide bg-surface-container/60 border border-white/5 px-2 py-0.5 rounded-md animate-pulse">
                  Streaming tokens...
                </span>
              </div>

              {/* Streaming Status Card */}
              <div className="w-full bg-surface-container-low/70 border border-white/5 p-2 rounded-lg">
                <div className="flex items-center gap-2 text-xs text-on-surface px-1">
                  <span className="material-symbols-outlined !text-white bg-transparent text-[15px] animate-spin">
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
                    <span className="ml-0.5 inline-block h-4 w-px animate-pulse bg-primary align-middle" />
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-outline py-2">
                    <span className="w-2 h-2 rounded-full bg-primary animate-ping" />
                    <span>Ionx is synthesizing reasoning...</span>
                  </div>
                )}
              </div>
            </div>
          )}

        </div>

        {/* Floating Fixed Console Dock Container */}
        <div className={`fixed bottom-0 left-0 right-0 z-40 px-space-md pb-space-md pointer-events-none flex flex-col items-center dock-container transition-[left] duration-200 ${isSidebarOpen ? "lg:left-64" : "lg:left-0"}`}>
          <div className="w-full max-w-3xl pointer-events-auto flex flex-col gap-1">
            {/* Compact prompt box - keeps the app's square-rounded style */}
            <form
              onSubmit={handleSubmit}
              className="w-full bg-surface-container-low/95 border border-white/10 shadow-2xl backdrop-blur-xl rounded-lg p-2 flex items-center gap-2 relative transition-all focus-within:border-primary/40 focus-within:ring-1 focus-within:ring-primary/20"
              style={{ borderRadius: "8px" }}
            >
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
                  <div className="ionx-popover absolute bottom-full left-0 z-50 mb-2 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-lg border border-white/10 bg-surface-container-high/95 shadow-2xl backdrop-blur-xl">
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
                            className={`block h-3 w-3 rounded-full bg-white transition-transform ${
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
                            className={`block h-3 w-3 rounded-full bg-white transition-transform ${
                              memoryEnabled ? "translate-x-3" : ""
                            }`}
                          />
                        </span>
                      </button>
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
                              onClick={() => onSelectModel(model.id)}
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
                aria-label={toolsMenuOpen ? "Close composer tools" : "Open composer tools"}
                aria-expanded={toolsMenuOpen}
                onClick={() => {
                  setToolsMenuOpen((open) => !open);
                  setModelDropdownOpen(false);
                }}
                className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md border border-white/10 bg-surface-container-high text-on-surface-variant transition-colors hover:bg-surface-bright hover:text-on-surface"
                title="Search, memory, and model options"
              >
                {toolsMenuOpen ? <X className="h-4 w-4 shrink-0" /> : <Plus className="h-4 w-4 shrink-0" />}
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                value={inputText}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                placeholder="Ask anything or synthesize code..."
                className="min-h-[30px] w-full resize-none overflow-y-auto bg-transparent px-1 py-1.5 text-sm text-on-surface placeholder:text-outline focus:outline-none max-h-36"
              />

              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStopStreaming}
                  className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md border border-white/20 bg-white/10 text-white hover:bg-white/15 active:scale-95"
                  title="Stop generation"
                >
                  <span className="material-symbols-outlined !text-white bg-transparent text-[14px] font-bold">
                    stop
                  </span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!inputText.trim() || isCreatingChat}
                  className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md border border-white/20 bg-white/10 text-white hover:bg-white/15 active:scale-95 disabled:cursor-not-allowed disabled:opacity-30"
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
