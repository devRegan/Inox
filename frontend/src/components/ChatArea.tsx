"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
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
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [feedbackState, setFeedbackState] = useState<Partial<Record<string, "up" | "down">>>({});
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
      <header className={`fixed top-0 right-0 h-14 bg-surface-container-lowest/90 backdrop-blur-xl z-40 border-b border-white/[0.04] transition-[left] duration-200 ${isSidebarOpen ? "left-0 lg:left-64" : "left-0 lg:left-0"}`}>
        <div className="h-14 w-full px-space-md flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={onToggleDesktopSidebar}
              aria-label={isSidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
              className="hidden lg:flex p-1.5 rounded-md hover:bg-surface-container text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
              title={isSidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
            >
              <span className="material-symbols-outlined !text-white bg-transparent text-[18px]">
                {isSidebarOpen ? "dock_to_left" : "dock_to_right"}
              </span>
            </button>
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

          {/* Right Header Cluster - Minimal Share action */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                if (navigator.share) {
                  navigator.share({
                    title: "Ionx AI Session",
                    url: window.location.href,
                  });
                } else {
                  navigator.clipboard.writeText(window.location.href);
                }
              }}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-medium border border-white/5 transition-all cursor-pointer"
            >
              <span className="material-symbols-outlined !text-white bg-transparent text-[15px]">ios_share</span>
              <span className="hidden sm:inline">Share</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="w-full pt-14 flex-1 bg-surface-container-lowest ionx-main">
        {/* Conversation River Scroll Area */}
        <div
          ref={conversationRiverRef}
          onScroll={handleConversationScroll}
          className="w-full max-w-4xl mx-auto px-space-md pt-5 flex flex-col gap-5 conversation-river"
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
                  {msg.sources && msg.sources.length > 0 && (
                    <div className="w-full bg-surface-container-low/50 border border-white/5 rounded-lg p-2.5 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] text-secondary font-medium font-label-mono">
                        <span className="material-symbols-outlined !text-white bg-transparent text-[14px]">travel_explore</span>
                        <span>LIVE WEB CITATIONS ({msg.sources.length})</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {msg.sources.map((s, idx) => (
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
                    <button
                      onClick={() =>
                        setFeedbackState((prev) => ({
                          ...prev,
                          [msg.id]: prev[msg.id] === "up" ? undefined : "up",
                        }))
                      }
                      className={`p-1 rounded-md hover:bg-surface-container transition-colors cursor-pointer ${
                        feedbackState[msg.id] === "up" ? "text-secondary" : "hover:text-secondary"
                      }`}
                      title="Helpful"
                    >
                      <span className="material-symbols-outlined !text-white bg-transparent text-[15px]">thumb_up</span>
                    </button>
                    <button
                      onClick={() =>
                        setFeedbackState((prev) => ({
                          ...prev,
                          [msg.id]: prev[msg.id] === "down" ? undefined : "down",
                        }))
                      }
                      className={`p-1 rounded-md hover:bg-surface-container transition-colors cursor-pointer ${
                        feedbackState[msg.id] === "down" ? "text-error" : "hover:text-error"
                      }`}
                      title="Not helpful"
                    >
                      <span className="material-symbols-outlined !text-white bg-transparent text-[15px]">thumb_down</span>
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
            {/* Main Input Box - Square-rounded (8px) matching other content boxes */}
            <form
              onSubmit={handleSubmit}
              className="w-full bg-surface-container-low/95 border border-white/10 shadow-2xl backdrop-blur-xl rounded-lg p-2.5 flex flex-col gap-2 relative transition-all focus-within:border-primary/40 focus-within:ring-1 focus-within:ring-primary/20"
              style={{ borderRadius: "8px" }}
            >
              {/* Textarea Input Field */}
              <textarea
                ref={textareaRef}
                rows={1}
                value={inputText}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                placeholder="Ask anything or synthesize code..."
                className="w-full bg-transparent resize-none text-on-surface placeholder:text-outline text-sm px-1.5 pr-10 pt-1 focus:outline-none max-h-36 overflow-y-auto"
              />

              {/* Dock Bottom Controls Cluster */}
              <div className="flex items-center justify-between pt-0.5">
                {/* Left Utilities Group: Model Selector Inside Here! */}
                <div className="flex items-center gap-1 flex-wrap">
                  {/* Model Selector Dropdown inside Prompt Box */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setModelDropdownOpen(!modelDropdownOpen)}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-container-high hover:bg-surface-bright text-xs font-medium text-on-surface border border-white/10 shadow-sm transition-all cursor-pointer"
                      title="Select AI Model"
                    >
                      <span className="font-medium text-xs tracking-tight">
                        {activeModelObj.name}
                      </span>
                      <span
                        className="material-symbols-outlined !text-white bg-transparent"
                        style={{ fontSize: "11px" }}
                      >
                        {modelDropdownOpen ? "expand_more" : "expand_less"}
                      </span>
                    </button>

                    {/* Upward-popping Model Selection Menu */}
                    {modelDropdownOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-40"
                          onClick={() => setModelDropdownOpen(false)}
                        />
                        <div className="absolute bottom-full mb-2 left-0 w-80 rounded-lg bg-surface-container-high/95 backdrop-blur-xl border border-white/10 shadow-2xl py-2 z-50 animate-in fade-in slide-in-from-bottom-2 duration-150">
                          <div className="px-3 py-1 text-[10px] font-semibold text-outline uppercase tracking-wider border-b border-white/5 font-label-mono flex items-center justify-between">
                            <span>Select Reasoning Model</span>
                            <span className="text-[9px] text-secondary">Groq Fast LPUs</span>
                          </div>
                          <div className="p-1 space-y-0.5">
                            {models.map((model) => (
                              <button
                                key={model.id}
                                type="button"
                                onClick={() => {
                                  onSelectModel(model.id);
                                  setModelDropdownOpen(false);
                                }}
                                className={`w-full text-left px-3 py-2 rounded-md flex items-start justify-between gap-2 transition-colors cursor-pointer ${
                                  selectedModel === model.id
                                    ? "bg-primary/15 text-primary"
                                    : "text-on-surface hover:bg-surface-bright"
                                }`}
                              >
                                <div className="space-y-0.5">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-semibold">
                                      {model.name}
                                    </span>
                                    <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-primary/20 text-primary border border-primary/30 font-label-mono">
                                      {model.badge}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-outline line-clamp-1">
                                    {model.description}
                                  </p>
                                </div>
                                {selectedModel === model.id && (
                                  <span className="material-symbols-outlined !text-white bg-transparent text-[15px] shrink-0 mt-0.5">
                                    check
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Web Search Active Toggle */}
                  <button
                    type="button"
                    onClick={onToggleWebSearch}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-surface-container-high hover:bg-surface-bright text-xs font-medium text-on-surface border border-white/10 shadow-sm transition-all cursor-pointer"
                    title="Toggle Tavily Real-Time Web Search"
                  >
                    <span
                      className="material-symbols-outlined !text-white bg-transparent"
                      style={{ fontSize: "12px" }}
                    >
                      travel_explore
                    </span>
                    <span className="hidden sm:inline font-medium">Search</span>
                  </button>

                  {/* Deep Memory Toggle */}
                  <button
                    type="button"
                    onClick={onToggleMemory}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-surface-container-high hover:bg-surface-bright text-xs font-medium text-on-surface border border-white/10 shadow-sm transition-all cursor-pointer"
                    title="Toggle Supabase Continuous Memory"
                  >
                    <span
                      className="material-symbols-outlined !text-white bg-transparent"
                      style={{ fontSize: "12px" }}
                    >
                      psychology
                    </span>
                    <span className="hidden sm:inline font-medium">Memory</span>
                  </button>

                </div>

                {/* Right Action Group */}
                <div className="absolute right-2 top-1/2 -translate-y-1/2">
                  {isStreaming ? (
                    <button
                      type="button"
                      onClick={onStopStreaming}
                      className="flex h-[30px] w-[30px] items-center justify-center rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/15 active:scale-95 cursor-pointer"
                      title="Stop generation"
                    >
                      <span
                        className="material-symbols-outlined !text-white bg-transparent"
                        style={{ fontSize: "14px", fontWeight: 700 }}
                      >
                        stop
                      </span>
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!inputText.trim() || isCreatingChat}
                      className="flex h-[30px] w-[30px] items-center justify-center rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/15 active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      title="Send message"
                    >
                      <span
                        className="material-symbols-outlined !text-white bg-transparent"
                        style={{ fontSize: "14px", fontWeight: 700 }}
                      >
                        arrow_upward
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </form>

            <div className="px-3 text-right text-outline/60 text-[9px]">
              Ionx may make mistakes. Verify critical facts.
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
