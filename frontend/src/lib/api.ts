import {
  Chat,
  ChatDetails,
  Memory,
  Message,
  ModelInfo,
  SourceCitation,
} from "@/types";
import { getSupabaseBrowserClient } from "@/lib/supabase";

const BACKEND_URL =
  process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";

let sessionTokenRequest: Promise<string> | null = null;

function backendConnectionError(): Error {
  return new Error(
    `Could not reach the Ionx backend at ${BACKEND_URL}. Confirm the Render backend is running, NEXT_PUBLIC_BACKEND_URL points to its public URL, and the backend FRONTEND_URL exactly matches this deployed frontend's origin.`
  );
}

async function getSessionToken(): Promise<string> {
  if (!sessionTokenRequest) {
    sessionTokenRequest = fetch(`${BACKEND_URL}/api/session`, {
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not establish local app session");
        const data = (await response.json()) as { token?: string };
        if (!data.token) throw new Error("Backend returned no local session token");
        return data.token;
      })
      .catch((error: unknown) => {
        sessionTokenRequest = null;
        if (error instanceof TypeError) throw backendConnectionError();
        throw error;
      });
  }
  return sessionTokenRequest;
}

export async function apiFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const send = async (token: string) => {
    const { data, error } = await getSupabaseBrowserClient().auth.getSession();
    if (error) {
      throw new Error(`Could not read Supabase auth session: ${error.message}`);
    }
    if (!data.session?.access_token) {
      throw new Error("Sign in to access your Ionx workspace.");
    }

    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    headers.set("X-Supabase-Access-Token", data.session.access_token);
    try {
      return await fetch(input, { ...init, headers });
    } catch (error) {
      if (error instanceof TypeError) throw backendConnectionError();
      throw error;
    }
  };
  let response = await send(await getSessionToken());
  if (response.status === 401) {
    sessionTokenRequest = null;
    response = await send(await getSessionToken());
  }
  return response;
}

export async function fetchHealth() {
  const res = await apiFetch(`${BACKEND_URL}/api/health`, { cache: "no-store" });
  if (!res.ok) throw new Error("Backend offline");
  return res.json();
}

export async function fetchSupabaseStatus() {
  const res = await apiFetch(`${BACKEND_URL}/api/supabase/status`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error("Could not check Supabase status");
  return res.json();
}

export async function fetchModels(): Promise<{
  default: string;
  models: ModelInfo[];
}> {
  const res = await apiFetch(`${BACKEND_URL}/api/models`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to fetch models");
  return res.json();
}

export async function fetchChats(): Promise<Chat[]> {
  const res = await apiFetch(`${BACKEND_URL}/api/chats`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to fetch chats");
  const data = await res.json();
  return data.chats || [];
}

export async function createChat(
  title: string,
  model: string
): Promise<Chat> {
  const res = await apiFetch(`${BACKEND_URL}/api/chats`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: jsonStringifySafe({ title, model }),
  });
  if (!res.ok) throw new Error("Failed to create chat");
  return res.json();
}

export async function saveTemporaryChat(
  title: string,
  model: string,
  messages: Array<{
    role: "user" | "assistant";
    content: string;
    sources?: SourceCitation[];
    metadata?: Record<string, unknown>;
  }>
): Promise<{ chat: Chat; messages: Message[] }> {
  const res = await apiFetch(`${BACKEND_URL}/api/chats/save-temporary`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: jsonStringifySafe({ title, model, messages }),
  });
  if (!res.ok) throw new Error("Failed to save temporary chat");
  return res.json();
}

export async function fetchChatDetails(
  chatId: string
): Promise<ChatDetails> {
  const res = await apiFetch(`${BACKEND_URL}/api/chats/${chatId}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error("Failed to fetch chat details");
  return res.json();
}

export async function fetchOlderMessages(
  chatId: string,
  before: string
): Promise<{ messages: Message[]; has_more: boolean }> {
  const params = new URLSearchParams({ before, limit: "100" });
  const res = await apiFetch(
    `${BACKEND_URL}/api/chats/${chatId}/messages?${params.toString()}`,
    { cache: "no-store" }
  );
  if (!res.ok) throw new Error("Failed to load older messages");
  return res.json();
}

export async function generateDocument(
  prompt: string,
  model: string
): Promise<string> {
  const res = await apiFetch(
    `${BACKEND_URL}/api/documents/generate`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: jsonStringifySafe({ prompt, model }),
    }
  );
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as
      | { detail?: string }
      | null;
    throw new Error(data?.detail || "Could not generate the document.");
  }
  const data = (await res.json()) as { content?: unknown };
  if (typeof data.content !== "string" || !data.content.trim()) {
    throw new Error("The AI service returned an empty document.");
  }
  return data.content;
}

export async function downloadDocumentPdf(
  title: string,
  content: string
): Promise<void> {
  const res = await apiFetch(`${BACKEND_URL}/api/documents/pdf`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: jsonStringifySafe({ title, content }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as
      | { detail?: string }
      | null;
    throw new Error(data?.detail || "Could not generate the PDF.");
  }
  if (!res.headers.get("content-type")?.includes("application/pdf")) {
    throw new Error("The backend returned an invalid PDF response.");
  }
  const filenameHeader = res.headers.get("content-disposition") || "";
  const encodedFilename = filenameHeader.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plainFilename = filenameHeader.match(/filename="([^"]+)"/i)?.[1];
  let filename = "ionx-document.pdf";
  if (encodedFilename) {
    try {
      filename = decodeURIComponent(encodedFilename);
    } catch {
      filename = plainFilename || filename;
    }
  } else if (plainFilename) {
    filename = plainFilename;
  }

  const objectUrl = URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export async function updateChat(
  chatId: string,
  updates: Partial<Chat>
): Promise<Chat> {
  const res = await apiFetch(`${BACKEND_URL}/api/chats/${chatId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: jsonStringifySafe(updates),
  });
  if (!res.ok) throw new Error("Failed to update chat");
  return res.json();
}

export async function deleteChat(chatId: string): Promise<boolean> {
  const res = await apiFetch(`${BACKEND_URL}/api/chats/${chatId}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("Failed to delete chat");
  const data = await res.json();
  return data.success;
}

export async function fetchMemories(): Promise<Memory[]> {
  const res = await apiFetch(`${BACKEND_URL}/api/memories`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to fetch memories");
  const data = await res.json();
  return data.memories || [];
}

export async function addMemory(
  memory_text: string,
  category: string = "user_fact"
): Promise<Memory> {
  const res = await apiFetch(`${BACKEND_URL}/api/memories`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: jsonStringifySafe({ memory_text, category }),
  });
  if (!res.ok) throw new Error("Failed to add memory");
  return res.json();
}

export async function deleteMemory(memoryId: string): Promise<boolean> {
  const res = await apiFetch(`${BACKEND_URL}/api/memories/${memoryId}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("Failed to delete memory");
  const data = await res.json();
  return data.success;
}

export async function searchMessages(query: string) {
  const res = await apiFetch(
    `${BACKEND_URL}/api/search?q=${encodeURIComponent(query)}`,
    { cache: "no-store" }
  );
  if (!res.ok) throw new Error("Search failed");
  const data = await res.json();
  return data.results || [];
}

export async function deleteAccount(): Promise<void> {
  const res = await apiFetch(`${BACKEND_URL}/api/account`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: jsonStringifySafe({ confirmation: "Yes delete account" }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as
      | { detail?: string }
      | null;
    throw new Error(data?.detail || "Could not delete your account.");
  }
}

function jsonStringifySafe(obj: object): string {
  return JSON.stringify(obj);
}
