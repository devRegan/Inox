"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Sidebar from "@/components/Sidebar";
import ChatArea from "@/components/ChatArea";
import SettingsModal from "@/components/SettingsModal";
import { Chat, Memory, Message, ModelInfo, SourceCitation, StreamEvent, StreamStatus } from "@/types";
import {
  deleteChat,
  apiFetch,
  fetchChatDetails,
  fetchChats,
  createChat,
  fetchOlderMessages,
  fetchMemories,
  fetchModels,
  fetchSupabaseStatus,
  updateChat,
} from "@/lib/api";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";

export default function Home() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [currentChatId, setCurrentChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>("openai/gpt-oss-120b");
  const [enableWebSearch, setEnableWebSearch] = useState<boolean>(true);
  const [enableMemory, setEnableMemory] = useState<boolean>(true);

  // Cross-chat memory & Supabase status
  const [memories, setMemories] = useState<Memory[]>([]);
  const [supabaseReady, setSupabaseReady] = useState<boolean>(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState<boolean>(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState<boolean>(true);
  const [isCreatingChat, setIsCreatingChat] = useState<boolean>(false);
  const [chatCreationError, setChatCreationError] = useState<string | null>(null);

  // Streaming state
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [streamStatus, setStreamStatus] = useState<StreamStatus>({
    stage: "idle",
    detail: "",
  });
  const [currentStreamContent, setCurrentStreamContent] = useState<string>("");
  const [currentStreamSources, setCurrentStreamSources] = useState<SourceCitation[]>([]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const currentChatIdRef = useRef<string | null>(null);
  const streamContentRef = useRef("");
  const streamFrameRef = useRef<number | null>(null);

  const loadInitialData = useCallback(async () => {
    const [modelsResult, chatsResult, memoriesResult, supabaseResult] =
      await Promise.allSettled([
        fetchModels(),
        fetchChats(),
        fetchMemories(),
        fetchSupabaseStatus(),
      ]);

    if (modelsResult.status === "fulfilled" && modelsResult.value.models?.length) {
      setModels(modelsResult.value.models);
      setSelectedModel(
        modelsResult.value.default || modelsResult.value.models[0].id
      );
    } else {
      if (modelsResult.status === "rejected") {
        console.warn("Could not load models from backend:", modelsResult.reason);
      }
      setModels([
        {
          id: "openai/gpt-oss-120b",
          name: "Ionx 3.5 Sonnet",
          description: "Flagship 120B reasoning model",
          badge: "Flagship",
          speed: "Ultra Fast",
        },
        {
          id: "qwen/qwen3.8-27b",
          name: "Qwen 3.8 27B",
          description: "Fast reasoning and code synthesis",
          badge: "Fast",
          speed: "Lightning",
        },
      ]);
    }

    if (chatsResult.status === "fulfilled") {
      setChats(chatsResult.value);
      currentChatIdRef.current = null;
      setCurrentChatId(null);
      setMessages([]);
      setHasOlderMessages(false);
    } else {
      console.warn("Could not load chats:", chatsResult.reason);
    }

    if (memoriesResult.status === "fulfilled") {
      setMemories(memoriesResult.value);
    } else {
      console.warn("Could not load memories:", memoriesResult.reason);
    }

    if (supabaseResult.status === "fulfilled") {
      setSupabaseReady(Boolean(supabaseResult.value.ready));
    } else {
      console.warn("Could not check Supabase status:", supabaseResult.reason);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void loadInitialData();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loadInitialData]);

  const handleSelectChat = async (chatId: string) => {
    if (isStreaming || isCreatingChat) return;
    currentChatIdRef.current = chatId;
    setCurrentChatId(chatId);
    try {
      const details = await fetchChatDetails(chatId);
      if (currentChatIdRef.current !== chatId) return;
      setMessages(details.messages || []);
      setHasOlderMessages(details.has_more);
      setSelectedModel(details.chat.model);
    } catch (err) {
      if (currentChatIdRef.current !== chatId) return;
      console.error(err);
    }
  };

  const handleNewChat = async () => {
    if (isStreaming || isCreatingChat) return;
    currentChatIdRef.current = null;
    setCurrentChatId(null);
    setMessages([]);
    setHasOlderMessages(false);
    setChatCreationError(null);
    setIsCreatingChat(true);
    try {
      const chat = await createChat("New Conversation", selectedModel);
      currentChatIdRef.current = chat.id;
      setCurrentChatId(chat.id);
      setChats((previous) => [chat, ...previous.filter((item) => item.id !== chat.id)]);
    } catch (error) {
      console.error("Could not create a new chat:", error);
      setChatCreationError("Could not create a new chat. Check the backend connection and try again.");
    } finally {
      setIsCreatingChat(false);
    }
  };

  const handleLoadOlderMessages = async () => {
    if (!currentChatId || isStreaming || !hasOlderMessages || loadingOlderMessages || !messages[0]) {
      return;
    }
    const chatId = currentChatId;
    setLoadingOlderMessages(true);
    try {
      const older = await fetchOlderMessages(chatId, messages[0].created_at);
      if (currentChatIdRef.current !== chatId) return;
      setMessages((current) => [...older.messages, ...current]);
      setHasOlderMessages(older.has_more);
    } catch (error) {
      console.error("Could not load older messages:", error);
    } finally {
      setLoadingOlderMessages(false);
    }
  };

  const handleDeleteChat = async (chatId: string) => {
    try {
      await deleteChat(chatId);
      const updated = chats.filter((c) => c.id !== chatId);
      setChats(updated);
      if (currentChatId === chatId) {
        if (updated.length > 0) {
          handleSelectChat(updated[0].id);
        } else {
          handleNewChat();
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleUpdateChatTitle = async (chatId: string, newTitle: string) => {
    try {
      await updateChat(chatId, { title: newTitle });
      setChats((prev) =>
        prev.map((c) => (c.id === chatId ? { ...c, title: newTitle } : c))
      );
    } catch (err) {
      console.error(err);
    }
  };

  const handleTogglePin = async (chatId: string, currentPinned: boolean) => {
    try {
      await updateChat(chatId, { is_pinned: !currentPinned });
      setChats((prev) => {
        const updated = prev.map((c) =>
          c.id === chatId ? { ...c, is_pinned: !currentPinned } : c
        );
        return [...updated].sort((a, b) => {
          if (a.is_pinned !== b.is_pinned) {
            return a.is_pinned ? -1 : 1;
          }
          return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
        });
      });
    } catch (err) {
      console.error(err);
    }
  };

  const handleSelectModel = async (model: string) => {
    setSelectedModel(model);
    if (!currentChatId) return;
    try {
      await updateChat(currentChatId, { model });
      setChats((previous) =>
        previous.map((chat) => chat.id === currentChatId ? { ...chat, model } : chat)
      );
    } catch (error) {
      console.error("Could not save chat model:", error);
    }
  };

  const handleStopStreaming = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
    setStreamStatus({ stage: "idle", detail: "" });
  };

  // Streaming message handler
  const handleSendMessage = async (text: string, retryMessageId?: string) => {
    if (!text.trim() || isStreaming || isCreatingChat) return;
    setChatCreationError(null);
    if (!retryMessageId) {
      const tempUserMsg: Message = {
        id: `temp-${Date.now()}`,
        chat_id: currentChatId || "",
        role: "user",
        content: text,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, tempUserMsg]);
    }

    setIsStreaming(true);
    streamContentRef.current = "";
    setCurrentStreamContent("");
    setCurrentStreamSources([]);
    setStreamStatus({ stage: "idle", detail: "Initializing Ionx reasoning..." });

    const activeChat = currentChatId
      ? chats.find((chat) => chat.id === currentChatId)
      : undefined;
    if (
      !retryMessageId &&
      currentChatId &&
      messages.length === 0 &&
      activeChat?.title === "New Conversation"
    ) {
      const trimmedText = text.trim();
      const title = trimmedText.slice(0, 35) + (trimmedText.length > 35 ? "..." : "");
      try {
        await updateChat(currentChatId, { title });
        setChats((previous) =>
          previous.map((chat) => chat.id === currentChatId ? { ...chat, title } : chat)
        );
      } catch (error) {
        console.error("Could not name the new chat:", error);
      }
    }

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    let activeChatId = currentChatId;
    let accumulatedText = "";
    let capturedSources: SourceCitation[] = [];
    let userMessageSaved = Boolean(retryMessageId);

    try {
      const response = await apiFetch(`${BACKEND_URL}/api/chat/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          chat_id: activeChatId,
          model: selectedModel,
          enable_web_search: enableWebSearch,
          enable_memory: enableMemory,
          retry_message_id: retryMessageId,
        }),
        signal: abortController.signal,
      });

      if (!response.ok || !response.body) {
        throw new Error(`HTTP error ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data: ")) continue;
          const jsonStr = trimmed.slice(6);
          try {
            const data = JSON.parse(jsonStr) as StreamEvent;

            if (data.type === "chat_created" && data.chat) {
              activeChatId = data.chat.id;
              currentChatIdRef.current = activeChatId;
              setCurrentChatId(activeChatId);
              setHasOlderMessages(false);
              setChats((prev) => [data.chat!, ...prev]);
            } else if (data.type === "status") {
              if (data.stage && data.detail) {
                setStreamStatus({ stage: data.stage, detail: data.detail });
              }
            } else if (data.type === "sources") {
              capturedSources = data.sources || [];
              setCurrentStreamSources(capturedSources);
            } else if (data.type === "user_message_saved" && data.message && typeof data.message !== "string") {
              userMessageSaved = true;
              setMessages((previous) => {
                let pendingIndex = -1;
                previous.forEach((message, index) => {
                  if (
                    message.role === "user" &&
                    message.id.startsWith("temp-") &&
                    message.content === (data.message as Message).content
                  ) {
                    pendingIndex = index;
                  }
                });
                return previous.map((message, index) =>
                  index === pendingIndex ? data.message as Message : message
                );
              });
            } else if (data.type === "warning") {
              setStreamStatus({
                stage: "search",
                detail: `Search warning: ${data.message || "Search unavailable"}`,
              });
              setMessages((previous) => [
                ...previous,
                {
                  id: `warning-${Date.now()}`,
                  chat_id: activeChatId || "",
                  role: "assistant",
                  content: `⚠️ **Web search unavailable:** ${data.message || "Search failed."} The answer will continue without live search results.`,
                  created_at: new Date().toISOString(),
                },
              ]);
            } else if (data.type === "error") {
              const errorText = typeof data.message === "string" ? data.message : "The request failed.";
              setMessages((previous) => [
                ...previous,
                {
                  id: `err-${Date.now()}`,
                  chat_id: activeChatId || "",
                  role: "assistant",
                  content: `⚠️ **Request failed:** ${errorText}`,
                  created_at: new Date().toISOString(),
                },
              ]);
            } else if (data.type === "token") {
              accumulatedText += data.token || "";
              streamContentRef.current = accumulatedText;
              if (streamFrameRef.current === null) {
                streamFrameRef.current = window.requestAnimationFrame(() => {
                  setCurrentStreamContent(streamContentRef.current);
                  streamFrameRef.current = null;
                });
              }
            } else if (data.type === "done" && data.chat_id) {
              const assistantMsg: Message = {
                id: data.message_id || `msg-${Date.now()}`,
                chat_id: data.chat_id,
                role: "assistant",
                content: accumulatedText,
                sources: capturedSources,
                metadata: { model: selectedModel },
                created_at: new Date().toISOString(),
              };

              setMessages((previous) => retryMessageId
                ? previous.map((message) => message.id === retryMessageId ? assistantMsg : message)
                : [...previous, assistantMsg]
              );

              if (data.title) {
                setChats((prev) =>
                  prev.map((c) =>
                    c.id === data.chat_id ? { ...c, title: data.title! } : c
                  )
                );
              }

              fetchMemories()
                .then(setMemories)
                .catch((error: unknown) =>
                  console.warn("Could not refresh memories:", error)
                );
            }
          } catch (e) {
            console.error("Error parsing SSE JSON chunk:", e);
          }
        }
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        console.log("Stream aborted by user.");
        if (!userMessageSaved && !retryMessageId) {
          setMessages((previous) =>
            previous.filter(
              (message) => !(message.id.startsWith("temp-") && message.content === text)
            )
          );
        }
      } else {
        console.error("Stream connection failed:", err);
        if (!userMessageSaved && !retryMessageId) {
          setMessages((previous) =>
            previous.filter(
              (message) => !(message.id.startsWith("temp-") && message.content === text)
            )
          );
        }
        const errorMsg: Message = {
          id: `err-${Date.now()}`,
          chat_id: activeChatId || "",
          role: "assistant",
          content: `⚠️ **Connection Error**: Could not reach Ionx backend at ${BACKEND_URL}. Ensure the FastAPI server is running on port 8000.`,
          created_at: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, errorMsg]);
      }
    } finally {
      setIsStreaming(false);
      if (streamFrameRef.current !== null) {
        window.cancelAnimationFrame(streamFrameRef.current);
        streamFrameRef.current = null;
      }
      streamContentRef.current = "";
      setCurrentStreamContent("");
      setCurrentStreamSources([]);
      setStreamStatus({ stage: "idle", detail: "" });
      abortControllerRef.current = null;
    }
  };

  const currentChat = chats.find((c) => c.id === currentChatId);

  return (
    <div className="ionx-app-scale min-h-screen bg-surface-container-lowest text-on-surface relative flex flex-col font-body-md antialiased overflow-hidden">
      {/* Left Sidebar from Design.html */}
      <Sidebar
        chats={chats}
        currentChatId={currentChatId}
        onSelectChat={handleSelectChat}
        onNewChat={handleNewChat}
        onDeleteChat={handleDeleteChat}
        onUpdateChatTitle={handleUpdateChatTitle}
        onTogglePin={handleTogglePin}
        onOpenSettings={() => setSettingsModalOpen(true)}
        isOpenMobile={mobileSidebarOpen}
        isOpenDesktop={desktopSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onToggleDesktop={() => setDesktopSidebarOpen((open) => !open)}
      />

      {/* Main Chat Workspace from Design.html */}
      <ChatArea
        currentChatId={currentChatId}
        currentChatTitle={currentChat?.title || ""}
        isSidebarOpen={desktopSidebarOpen}
        onToggleDesktopSidebar={() => setDesktopSidebarOpen((open) => !open)}
        messages={messages}
        hasOlderMessages={hasOlderMessages}
        loadingOlderMessages={loadingOlderMessages}
        onLoadOlderMessages={handleLoadOlderMessages}
        models={models}
        selectedModel={selectedModel}
        onSelectModel={handleSelectModel}
        webSearchEnabled={enableWebSearch}
        memoryEnabled={enableMemory}
        onToggleWebSearch={() => setEnableWebSearch((enabled) => !enabled)}
        onToggleMemory={() => setEnableMemory((enabled) => !enabled)}
        onSendMessage={handleSendMessage}
        onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
        isCreatingChat={isCreatingChat}
        chatCreationError={chatCreationError}
        isStreaming={isStreaming}
        streamStatus={streamStatus}
        currentStreamContent={currentStreamContent}
        currentStreamSources={currentStreamSources}
        onStopStreaming={handleStopStreaming}
      />

      {/* Settings & Intelligence Hub Modal from Design.html */}
      <SettingsModal
        isOpen={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        memories={memories}
        onRefreshMemories={() => fetchMemories().then(setMemories)}
        supabaseReady={supabaseReady}
        onRefreshSupabaseStatus={async () => {
          const res = await fetchSupabaseStatus();
          setSupabaseReady(Boolean(res.ready));
        }}
        selectedModel={selectedModel}
      />
    </div>
  );
}
