"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { usePathname, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import Sidebar from "@/components/Sidebar";
import ChatArea from "@/components/ChatArea";
import SettingsModal from "@/components/SettingsModal";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase";
import {
  AccountProfile,
  AppTheme,
  Chat,
  Message,
  ModelInfo,
  SourceCitation,
  StreamEvent,
  StreamStatus,
} from "@/types";
import {
  deleteAccount,
  deleteChat,
  apiFetch,
  fetchChatDetails,
  fetchChats,
  fetchOlderMessages,
  fetchSupabaseStatus,
  saveTemporaryChat,
  updateChat,
} from "@/lib/api";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";
const AVAILABLE_MODEL_INFO: ModelInfo[] = [
  {
    id: "openai/gpt-oss-120b",
    name: "GPT-OSS 120B (Groq)",
    description: "Deep reasoning",
    badge: "Flagship",
    speed: "Ultra Fast",
  },
  {
    id: "qwen/qwen3.8-27b",
    name: "Qwen 3.8 27B (Groq)",
    description: "Fast coding",
    badge: "Fast",
    speed: "Lightning",
  },
  {
    id: "openai/gpt-oss-20b",
    name: "GPT-OSS 20B (Groq)",
    description: "Quick responses",
    badge: "Compact",
    speed: "Instant",
  },
];

export default function Home() {
  const router = useRouter();
  const pathname = usePathname();
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [chats, setChats] = useState<Chat[]>([]);
  const [currentChatId, setCurrentChatId] = useState<string | null>(null);
  const [isTemporaryChat, setIsTemporaryChat] = useState(false);
  const [isSavingTemporaryChat, setIsSavingTemporaryChat] = useState(false);
  const [temporaryChatSaveError, setTemporaryChatSaveError] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [models] = useState<ModelInfo[]>(AVAILABLE_MODEL_INFO);
  const [selectedModel, setSelectedModel] = useState<string>("openai/gpt-oss-120b");
  const [enableWebSearch, setEnableWebSearch] = useState<boolean>(true);
  const [enableMemory, setEnableMemory] = useState<boolean>(true);
  const [profile, setProfile] = useState<AccountProfile>({
    displayName: "Your profile",
    role: "",
    company: "",
    location: "",
    bio: "",
    website: "",
    avatarDataUrl: "",
  });
  const [theme, setTheme] = useState<AppTheme>("dark");

  // Supabase status is loaded only when settings are opened.
  const [supabaseReady, setSupabaseReady] = useState<boolean>(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState<boolean>(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState<boolean>(true);

  // Streaming state
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [streamStatus, setStreamStatus] = useState<StreamStatus>({
    stage: "idle",
    detail: "",
  });
  const [currentStreamContent, setCurrentStreamContent] = useState<string>("");
  const [currentStreamSources, setCurrentStreamSources] = useState<SourceCitation[]>([]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const temporaryChatIdRef = useRef<string | null>(null);
  const currentChatIdRef = useRef<string | null>(null);
  const handledPathRef = useRef<string | null>(null);
  const newRouteModeRef = useRef<"normal" | "temporary" | null>(null);
  const streamContentRef = useRef("");
  const streamFrameRef = useRef<number | null>(null);
  const authUserId = authUser?.id;
  const authUserEmail = authUser?.email;
  const userMetadata = authUser?.user_metadata;
  const metadataName =
    typeof userMetadata?.full_name === "string"
      ? userMetadata.full_name
      : typeof userMetadata?.name === "string"
        ? userMetadata.name
        : "";

  useEffect(() => {
    if (!isSupabaseConfigured) {
      router.replace("/login");
      return;
    }

    let active = true;
    const { data: { subscription } } =
      getSupabaseBrowserClient().auth.onAuthStateChange((_event, session) => {
        if (!active) return;
        const user = session?.user ?? null;
        setAuthUser(user);
        setAuthLoading(false);
        if (!user) router.replace("/login");
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };

  }, [router]);

  const loadInitialData = useCallback(() => {
    void fetchChats()
      .then((loadedChats) => setChats(loadedChats))
      .catch((error: unknown) => console.warn("Could not load chats:", error));
  }, []);

  useEffect(() => {
    if (authLoading || !authUser?.id) return;

    if (pathname === "/new") {
      if (handledPathRef.current === pathname) return;
      handledPathRef.current = pathname;
      const temporary = newRouteModeRef.current === "temporary";
      newRouteModeRef.current = null;
      setIsTemporaryChat(temporary);
      setTemporaryChatSaveError(null);
      temporaryChatIdRef.current = temporary
        ? temporaryChatIdRef.current ?? crypto.randomUUID()
        : null;
      currentChatIdRef.current = null;
      setCurrentChatId(null);
      setMessages([]);
      setHasOlderMessages(false);
      return;
    }

    const chatRoute = pathname.match(/^\/chat\/([^/]+)$/);
    if (!chatRoute) {
      router.replace("/new");
      return;
    }
    if (handledPathRef.current === pathname) return;
    handledPathRef.current = pathname;
    const chatId = chatRoute[1];
    setIsTemporaryChat(false);
    setTemporaryChatSaveError(null);
    temporaryChatIdRef.current = null;
    if (currentChatIdRef.current === chatId) return;

    currentChatIdRef.current = chatId;
    setCurrentChatId(chatId);
    setMessages(chatDetailsCacheRef.current.get(chatId) || []);
    setHasOlderMessages(false);
    void fetchChatDetails(chatId)
      .then((details) => {
        if (currentChatIdRef.current !== chatId) return;
        chatDetailsCacheRef.current.set(chatId, details.messages || []);
        setMessages(details.messages || []);
        setHasOlderMessages(details.has_more);
        setSelectedModel(details.chat.model);
        setChats((previous) =>
          previous.some((chat) => chat.id === chatId)
            ? previous.map((chat) => chat.id === chatId ? details.chat : chat)
            : [details.chat, ...previous]
        );
      })
      .catch((error: unknown) => {
        if (currentChatIdRef.current === chatId) {
          console.error("Could not load chat:", error);
        }
      });
  }, [authLoading, authUser?.id, pathname, router]);

  useEffect(() => {
    if (authLoading || !authUser?.id) return;
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void loadInitialData();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loadInitialData, authLoading, authUser?.id]);

  useEffect(() => {
    if (!authUserId) return;
    let active = true;
    const timer = window.setTimeout(() => {
      try {
        const defaultProfile: AccountProfile = {
          displayName: metadataName || authUserEmail?.split("@")[0] || "Your profile",
          role: "",
          company: "",
          location: "",
          bio: "",
          website: "",
          avatarDataUrl: "",
        };
        setProfile(defaultProfile);

        const savedProfile = localStorage.getItem(
          `ionx-account-profile-${authUserId}`
        );
        if (savedProfile) {
          const parsed = JSON.parse(savedProfile) as Partial<AccountProfile>;
          if (
            typeof parsed.displayName === "string" &&
            typeof parsed.role === "string" &&
            typeof parsed.company === "string" &&
            typeof parsed.location === "string" &&
            typeof parsed.bio === "string" &&
            typeof parsed.website === "string" &&
            active
          ) {
            setProfile({
              ...defaultProfile,
              displayName: parsed.displayName.slice(0, 48),
              role: parsed.role.slice(0, 80),
              company: parsed.company.slice(0, 80),
              location: parsed.location.slice(0, 80),
              bio: parsed.bio.slice(0, 280),
              website: parsed.website.slice(0, 200),
            });
          }
        }
        const storedTheme = localStorage.getItem("ionx-theme");
        if (active && (storedTheme === "light" || storedTheme === "dark")) {
          setTheme(storedTheme);
          document.documentElement.classList.toggle("theme-light", storedTheme === "light");
          document.documentElement.classList.toggle("dark", storedTheme === "dark");
        }
        const storedWebSearch = localStorage.getItem(
          `ionx-feature-web-search-${authUserId}`
        );
        const storedMemory = localStorage.getItem(
          `ionx-feature-memory-${authUserId}`
        );
        if (active) {
          setEnableWebSearch(storedWebSearch !== "false");
          setEnableMemory(storedMemory !== "false");
        }
      } catch (error) {
        console.error("Could not load local account preferences:", error);
      }
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [authUserId, authUserEmail, metadataName]);

  useEffect(() => {
    if (!authUserId) return;
    let active = true;
    void Promise.resolve(
      getSupabaseBrowserClient()
        .from("profiles")
        .select("avatar_url")
        .eq("auth_user_id", authUserId)
        .maybeSingle()
    )
      .then(({ data, error }) => {
        if (error) {
          console.warn("Could not load the Supabase profile photo:", error);
          return;
        }
        if (active && typeof data?.avatar_url === "string") {
          setProfile((current) => ({
            ...current,
            avatarDataUrl: data.avatar_url,
          }));
        }
      })
      .catch((error: unknown) => {
        console.warn("Could not load the Supabase profile photo:", error);
      });
    return () => {
      active = false;
    };
  }, [authUserId]);

  const handleProfileChange = (nextProfile: AccountProfile): boolean => {
    if (!authUser) return false;
    try {
      const { displayName, role, company, location, bio, website } = nextProfile;
      localStorage.setItem(
        `ionx-account-profile-${authUser.id}`,
        JSON.stringify({ displayName, role, company, location, bio, website })
      );
      setProfile(nextProfile);
      return true;
    } catch (error) {
      console.error("Could not save local account profile:", error);
      return false;
    }
  };

  const handleAvatarUpload = async (file: File): Promise<string> => {
    if (!authUser) throw new Error("Sign in before changing your profile photo.");
    const supabase = getSupabaseBrowserClient();
    const photoPath = `${authUser.id}/avatar`;
    const { error: uploadError } = await supabase.storage
      .from("profile-photos")
      .upload(photoPath, file, {
        cacheControl: "0",
        contentType: file.type,
        upsert: true,
      });
    if (uploadError) {
      throw new Error(`Could not upload profile photo: ${uploadError.message}`);
    }

    const photoUrl = `${supabase.storage
      .from("profile-photos")
      .getPublicUrl(photoPath).data.publicUrl}?updated=${Date.now()}`;
    const { data, error } = await supabase
      .from("profiles")
      .update({ avatar_url: photoUrl })
      .eq("auth_user_id", authUser.id)
      .select("auth_user_id")
      .maybeSingle();
    if (error) {
      throw new Error(`Could not save the profile photo: ${error.message}`);
    }
    if (!data) {
      throw new Error("Your Supabase profile is missing. Run the updated Supabase.sql and try again.");
    }

    setProfile((current) => ({ ...current, avatarDataUrl: photoUrl }));
    return photoUrl;
  };

  const handleAvatarRemove = async (): Promise<string> => {
    if (!authUser) throw new Error("Sign in before changing your profile photo.");
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase
      .from("profiles")
      .update({ avatar_url: "" })
      .eq("auth_user_id", authUser.id)
      .select("auth_user_id")
      .maybeSingle();
    if (error) {
      throw new Error(`Could not update your profile photo: ${error.message}`);
    }
    if (!data) {
      throw new Error("Your Supabase profile is missing. Run the updated Supabase.sql and try again.");
    }

    setProfile((current) => ({ ...current, avatarDataUrl: "" }));
    const { error: removeError } = await supabase.storage
      .from("profile-photos")
      .remove([`${authUser.id}/avatar`]);
    if (removeError) {
      console.error("Could not clean up reset profile photo:", removeError);
      throw new Error(
        `Profile photo was reset, but the old upload could not be deleted: ${removeError.message}`
      );
    }
    return "";
  };

  const handleSignOut = async () => {
    const { error } = await getSupabaseBrowserClient().auth.signOut();
    if (error) {
      console.error("Could not sign out:", error);
      return;
    }
    router.replace("/login");
  };

  const handleAccountDeletion = async () => {
    if (!authUser) throw new Error("Sign in before deleting your account.");
    await deleteAccount();
    try {
      localStorage.removeItem(`ionx-account-profile-${authUser.id}`);
      localStorage.removeItem(`ionx-feature-web-search-${authUser.id}`);
      localStorage.removeItem(`ionx-feature-memory-${authUser.id}`);
    } catch (error) {
      console.error("Could not clear local account data:", error);
    }
    const { error } = await getSupabaseBrowserClient().auth.signOut({
      scope: "local",
    });
    if (error) {
      console.error("Account was deleted, but local sign-out failed:", error);
    }
    setSettingsModalOpen(false);
    setAuthUser(null);
    router.replace("/login");
  };

  const handleThemeChange = (nextTheme: AppTheme): boolean => {
    try {
      localStorage.setItem("ionx-theme", nextTheme);
      document.documentElement.classList.toggle("theme-light", nextTheme === "light");
      document.documentElement.classList.toggle("dark", nextTheme === "dark");
      setTheme(nextTheme);
      return true;
    } catch (error) {
      console.error("Could not save theme preference:", error);
      return false;
    }
  };

  const handleFeatureToggle = (
    feature: "web-search" | "memory",
    enabled: boolean
  ): boolean => {
    if (!authUserId) return false;
    try {
      localStorage.setItem(`ionx-feature-${feature}-${authUserId}`, String(enabled));
      if (feature === "web-search") setEnableWebSearch(enabled);
      else setEnableMemory(enabled);
      return true;
    } catch (error) {
      console.error(`Could not save ${feature} preference:`, error);
      return false;
    }
  };

  const handleRefreshSupabaseStatus = useCallback(async () => {
    const result = await fetchSupabaseStatus();
    setSupabaseReady(Boolean(result.ready));
  }, []);

  const handleOpenSettings = useCallback(() => {
    setSettingsModalOpen(true);
    void handleRefreshSupabaseStatus().catch((error: unknown) =>
      console.warn("Could not check Supabase status:", error)
    );
  }, [handleRefreshSupabaseStatus]);

  const chatDetailsCacheRef = useRef(new Map<string, Message[]>());

  const handleSelectChat = useCallback((chatId: string) => {
    if (isStreaming) return;
    router.push(`/chat/${encodeURIComponent(chatId)}`);
  }, [isStreaming, router]);

  const handleNewChat = useCallback(() => {
    if (isStreaming) return;
    newRouteModeRef.current = "normal";
    setIsTemporaryChat(false);
    setTemporaryChatSaveError(null);
    temporaryChatIdRef.current = null;
    currentChatIdRef.current = null;
    setCurrentChatId(null);
    setMessages([]);
    setHasOlderMessages(false);
    if (pathname !== "/new") router.push("/new");
  }, [isStreaming, pathname, router]);

  const handleNewTemporaryChat = useCallback(() => {
    if (isStreaming) return;
    newRouteModeRef.current = "temporary";
    setIsTemporaryChat(true);
    setTemporaryChatSaveError(null);
    temporaryChatIdRef.current = crypto.randomUUID();
    currentChatIdRef.current = null;
    setCurrentChatId(null);
    setMessages([]);
    setHasOlderMessages(false);
    if (pathname !== "/new") router.push("/new");
  }, [isStreaming, pathname, router]);

  const handleSaveTemporaryChat = async () => {
    if (!isTemporaryChat || isSavingTemporaryChat) return;
    const saveableMessages = messages.filter(
      (message): message is Message & { role: "user" | "assistant" } =>
        (message.role === "user" || message.role === "assistant") &&
        !message.id.startsWith("warning-") &&
        !message.id.startsWith("err-")
    );
    if (!saveableMessages.some((message) => message.role === "user")) return;

    const firstPrompt = saveableMessages
      .find((message) => message.role === "user")
      ?.content.trim();
    if (!firstPrompt) return;
    const title = firstPrompt.slice(0, 35) + (firstPrompt.length > 35 ? "..." : "");
    setIsSavingTemporaryChat(true);
    setTemporaryChatSaveError(null);
    try {
      const saved = await saveTemporaryChat(
        title || "Temporary Conversation",
        selectedModel,
        saveableMessages.map((message) => ({
          role: message.role,
          content:
            message.role === "user" && message.imageName
              ? `${message.content}\n\n[Image attached: ${message.imageName}]`
              : message.content,
          sources: message.sources,
          metadata: message.imageName
            ? {
                attachment: {
                  name: message.imageName,
                  type: "image",
                },
              }
            : message.metadata ?? {},
        }))
      );
      setChats((previous) =>
        [
          saved.chat,
          ...previous.filter((chat) => chat.id !== saved.chat.id),
        ].sort((a, b) => {
          if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
          return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
        })
      );
      setMessages(
        saved.messages.map((savedMessage, index) => ({
          ...savedMessage,
          imagePreview: saveableMessages[index]?.imagePreview,
          imageName: saveableMessages[index]?.imageName,
        }))
      );
      temporaryChatIdRef.current = null;
      currentChatIdRef.current = saved.chat.id;
      setCurrentChatId(saved.chat.id);
      setIsTemporaryChat(false);
      router.replace(`/chat/${encodeURIComponent(saved.chat.id)}`);
    } catch (error) {
      console.error("Could not save temporary chat:", error);
      setTemporaryChatSaveError(
        error instanceof Error ? error.message : "Could not save temporary chat."
      );
    } finally {
      setIsSavingTemporaryChat(false);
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

  const handleDeleteChat = useCallback(async (chatId: string) => {
    const deletedChat = chats.find((chat) => chat.id === chatId);
    const remainingChats = chats.filter((chat) => chat.id !== chatId);
    const wasActiveChat = currentChatIdRef.current === chatId;
    setChats(remainingChats);
    chatDetailsCacheRef.current.delete(chatId);
    if (wasActiveChat) {
      currentChatIdRef.current = null;
      setCurrentChatId(null);
      setMessages([]);
      setHasOlderMessages(false);
      if (remainingChats.length > 0) {
        void handleSelectChat(remainingChats[0].id);
      }
    }
    try {
      await deleteChat(chatId);
      if (wasActiveChat && remainingChats.length === 0) handleNewChat();
    } catch (err) {
      console.error("Could not delete chat:", err);
      if (deletedChat) {
        setChats((previous) => [deletedChat, ...previous].sort((a, b) => {
          if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
          return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
        }));
      }
      if (wasActiveChat) void handleSelectChat(chatId);
    }
  }, [chats, handleNewChat, handleSelectChat]);

  const handleExportChat = useCallback(async (chatId: string) => {
    try {
      const detail = await fetchChatDetails(chatId);
      let allMessages = detail.messages;
      let hasMore = detail.has_more;
      while (hasMore && allMessages.length > 0) {
        const older = await fetchOlderMessages(chatId, allMessages[0].created_at);
        allMessages = [...older.messages, ...allMessages];
        hasMore = older.has_more;
      }

      const body = [
        `# ${detail.chat.title}`,
        "",
        `- Model: ${detail.chat.model}`,
        `- Created: ${new Date(detail.chat.created_at).toLocaleString()}`,
        "",
        ...allMessages.flatMap((message) => {
          if (message.role !== "user" && message.role !== "assistant") return [];
          const parts = [
            `## ${message.role === "user" ? "You" : "Ionx"}`,
            "",
            message.content,
          ];
          if (message.sources?.length) {
            parts.push(
              "",
              "Sources:",
              ...message.sources.map((source) => `- [${source.title}](${source.url})`)
            );
          }
          return [...parts, ""];
        }),
      ].join("\n");
      const file = new Blob([body], { type: "text/markdown;charset=utf-8" });
      const fileUrl = URL.createObjectURL(file);
      const link = document.createElement("a");
      const safeTitle =
        detail.chat.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") ||
        "ionx-chat";
      link.href = fileUrl;
      link.download = `${safeTitle}.md`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(fileUrl), 1000);
    } catch (error) {
      console.error("Could not export chat:", error);
    }
  }, []);

  const handleUpdateChatTitle = useCallback(async (chatId: string, newTitle: string) => {
    const previousTitle = chats.find((chat) => chat.id === chatId)?.title;
    setChats((previous) =>
      previous.map((chat) => (chat.id === chatId ? { ...chat, title: newTitle } : chat))
    );
    try {
      await updateChat(chatId, { title: newTitle });
    } catch (err) {
      console.error("Could not update chat title:", err);
      if (previousTitle !== undefined) {
        setChats((previous) =>
          previous.map((chat) =>
            chat.id === chatId && chat.title === newTitle
              ? { ...chat, title: previousTitle }
              : chat
          )
        );
      }
    }
  }, [chats]);

  const handleTogglePin = useCallback(async (chatId: string, currentPinned: boolean) => {
    setChats((previous) => {
      const updated = previous.map((chat) =>
        chat.id === chatId ? { ...chat, is_pinned: !currentPinned } : chat
      );
      return [...updated].sort((a, b) => {
        if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
        return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
      });
    });
    try {
      await updateChat(chatId, { is_pinned: !currentPinned });
    } catch (err) {
      console.error("Could not update chat pin:", err);
      setChats((previous) => {
        const reverted = previous.map((chat) =>
          chat.id === chatId ? { ...chat, is_pinned: currentPinned } : chat
        );
        return [...reverted].sort((a, b) => {
          if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
          return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
        });
      });
    }
  }, []);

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

  const handleCloseMobileSidebar = useCallback(
    () => setMobileSidebarOpen(false),
    []
  );
  const handleToggleDesktopSidebar = useCallback(
    () => setDesktopSidebarOpen((open) => !open),
    []
  );
  const handleOpenMobileSidebar = useCallback(
    () => setMobileSidebarOpen(true),
    []
  );

  // Streaming message handler
  const handleSendMessage = async (
    text: string,
    retryMessageId?: string,
    imageAttachment?: { dataUrl: string; name: string }
  ) => {
    if (!text.trim() || isStreaming) return;
    const sendingTemporaryChat = isTemporaryChat;
    if (!retryMessageId) {
      const tempUserMsg: Message = {
        id: `temp-${Date.now()}`,
        chat_id: currentChatId || "",
        role: "user",
        content: text,
        imagePreview: imageAttachment?.dataUrl,
        imageName: imageAttachment?.name,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, tempUserMsg]);
    }

    setIsStreaming(true);
    streamContentRef.current = "";
    setCurrentStreamContent("");
    setCurrentStreamSources([]);
    setStreamStatus({ stage: "idle", detail: "Initializing Ionx reasoning..." });

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    let activeChatId = currentChatIdRef.current;
    let accumulatedText = "";
    let capturedSources: SourceCitation[] = [];
    let pdfOnlyRequest = false;
    let userMessageSaved = Boolean(retryMessageId);

    try {
      if (abortController.signal.aborted) {
        throw new DOMException("The operation was aborted.", "AbortError");
      }

      const response = await apiFetch(`${BACKEND_URL}/api/chat/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          chat_id: sendingTemporaryChat
            ? temporaryChatIdRef.current
            : activeChatId,
          temporary: sendingTemporaryChat,
          history: sendingTemporaryChat
            ? messages
                .filter(
                  (message): message is Message & { role: "user" | "assistant" } =>
                    (message.role === "user" || message.role === "assistant") &&
                    !message.id.startsWith("warning-") &&
                    !message.id.startsWith("err-")
                )
                .slice(-20)
                .map((message) => ({
                  id: message.id,
                  role: message.role,
                  content:
                    message.role === "user" && message.imageName
                      ? `${message.content}\n\n[Image attached: ${message.imageName}]`
                      : message.content,
                }))
            : [],
          model: selectedModel,
          enable_web_search: enableWebSearch,
          enable_memory: enableMemory,
          image_data: imageAttachment?.dataUrl,
          image_name: imageAttachment?.name,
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
              setChats((prev) =>
                [data.chat!, ...prev.filter((chat) => chat.id !== data.chat!.id)]
                  .sort((a, b) => {
                    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
                    return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
                  })
              );
              router.replace(`/chat/${encodeURIComponent(activeChatId)}`);
            } else if (data.type === "status") {
              if (data.stage && data.detail) {
                setStreamStatus(pdfOnlyRequest
                  ? { stage: "pdf_generating", detail: "Preparing your PDF..." }
                  : { stage: data.stage, detail: data.detail });
              }
            } else if (data.type === "document_mode" && data.pdf_only) {
              pdfOnlyRequest = true;
              setStreamStatus({ stage: "pdf_generating", detail: "Preparing your PDF..." });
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
                    (data.message as Message).content.startsWith(message.content)
                  ) {
                    pendingIndex = index;
                  }
                });
                return previous.map((message, index) =>
                  index === pendingIndex
                    ? {
                        ...(data.message as Message),
                        imagePreview: imageAttachment?.dataUrl,
                        imageName: imageAttachment?.name,
                      }
                    : message
                );
              });
            } else if (data.type === "warning") {
              if (!pdfOnlyRequest) {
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
              }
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
              if (streamFrameRef.current !== null) {
                window.cancelAnimationFrame(streamFrameRef.current);
                streamFrameRef.current = null;
              }
              const assistantMsg: Message = {
                id: data.message_id || `msg-${Date.now()}`,
                chat_id: data.chat_id,
                role: "assistant",
                content: accumulatedText,
                sources: capturedSources,
                metadata: {
                  model: imageAttachment ? "qwen/qwen3.8-27b" : selectedModel,
                  ...(data.metadata ?? {}),
                },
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
          content: activeChatId
            ? `⚠️ **Connection Error**: Could not reach Ionx backend at ${BACKEND_URL}. Ensure the FastAPI server is running on port 8000.`
            : `⚠️ **Could not start chat:** ${err instanceof Error ? err.message : "The request failed."}`,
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

  if (authLoading || !authUser) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-surface-container-lowest text-sm text-on-surface-variant">
        <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-primary" />
        Checking your account...
      </main>
    );
  }

  return (
    <div className="ionx-app-scale h-screen h-[100dvh] w-full bg-surface-container-lowest text-on-surface relative flex overflow-hidden font-body-md antialiased">
      {/* Left Sidebar from Design.html */}
      <Sidebar
        chats={chats}
        currentChatId={currentChatId}
        onSelectChat={handleSelectChat}
        onNewChat={handleNewChat}
        onNewTemporaryChat={handleNewTemporaryChat}
        onDeleteChat={handleDeleteChat}
        onUpdateChatTitle={handleUpdateChatTitle}
        onTogglePin={handleTogglePin}
        onExportChat={handleExportChat}
        onOpenSettings={handleOpenSettings}
        profile={profile}
        accountEmail={authUser.email || ""}
        isOpenMobile={mobileSidebarOpen}
        isOpenDesktop={desktopSidebarOpen}
        onCloseMobile={handleCloseMobileSidebar}
        onToggleDesktop={handleToggleDesktopSidebar}
        theme={theme}
        onToggleTheme={() => handleThemeChange(theme === "dark" ? "light" : "dark")}
      />

      {/* Main Chat Workspace from Design.html */}
      <ChatArea
        key={authUser.id}
        accountId={authUser.id}
        currentChatId={currentChatId}
        currentChatTitle={currentChat?.title || ""}
        profileDisplayName={profile.displayName}
        profileAvatarDataUrl={profile.avatarDataUrl}
        isSidebarOpen={desktopSidebarOpen}
        onToggleDesktopSidebar={handleToggleDesktopSidebar}
        messages={messages}
        hasOlderMessages={hasOlderMessages}
        loadingOlderMessages={loadingOlderMessages}
        onLoadOlderMessages={handleLoadOlderMessages}
        models={models}
        selectedModel={selectedModel}
        onSelectModel={handleSelectModel}
        onSendMessage={handleSendMessage}
        onNewChat={handleNewChat}
        isTemporaryChat={isTemporaryChat}
        onSaveTemporaryChat={() => void handleSaveTemporaryChat()}
        isSavingTemporaryChat={isSavingTemporaryChat}
        temporaryChatSaveError={temporaryChatSaveError}
        onOpenMobileSidebar={handleOpenMobileSidebar}
        isStreaming={isStreaming}
        streamStatus={streamStatus}
        currentStreamContent={currentStreamContent}
        currentStreamSources={currentStreamSources}
        onStopStreaming={handleStopStreaming}
        webSearchEnabled={enableWebSearch}
        onToggleWebSearch={() => handleFeatureToggle("web-search", !enableWebSearch)}
        memoryEnabled={enableMemory}
        onToggleMemory={() => handleFeatureToggle("memory", !enableMemory)}
        theme={theme}
        onToggleTheme={() => handleThemeChange(theme === "dark" ? "light" : "dark")}
      />

      {/* Settings & Intelligence Hub Modal from Design.html */}
      {settingsModalOpen && (
        <SettingsModal
          isOpen={settingsModalOpen}
          onClose={() => setSettingsModalOpen(false)}
          onSignOut={() => void handleSignOut()}
          onDeleteAccount={handleAccountDeletion}
          supabaseReady={supabaseReady}
          onRefreshSupabaseStatus={setSupabaseReady}
          webSearchEnabled={enableWebSearch}
          memoryEnabled={enableMemory}
          onFeatureToggle={handleFeatureToggle}
          selectedModel={selectedModel}
          profile={profile}
          accountEmail={authUser.email || ""}
          onProfileChange={handleProfileChange}
          onAvatarUpload={handleAvatarUpload}
          onAvatarRemove={handleAvatarRemove}
          theme={theme}
          onThemeChange={handleThemeChange}
        />
      )}
    </div>
  );
}
