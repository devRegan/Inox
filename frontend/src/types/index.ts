export interface SourceCitation {
  title: string;
  url: string;
  snippet: string;
  score?: number;
  kind?: "image";
}

export interface Message {
  id: string;
  chat_id: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  sources?: SourceCitation[];
  metadata?: Record<string, string | number | boolean | null>;
  imagePreview?: string;
  imageName?: string;
  created_at: string;
}

export interface AccountProfile {
  displayName: string;
  role: string;
  company: string;
  location: string;
  bio: string;
  website: string;
  avatarDataUrl: string;
}

export type AppTheme = "dark" | "light";

export interface Chat {
  id: string;
  user_email: string;
  title: string;
  model: string;
  is_pinned: boolean;
  system_prompt?: string;
  metadata?: Record<string, string | number | boolean | null>;
  created_at: string;
  updated_at: string;
}

export interface ChatDetails {
  chat: Chat;
  messages: Message[];
  has_more: boolean;
}

export interface Memory {
  id: string;
  user_email: string;
  chat_id?: string;
  category: "user_fact" | "project_context" | "preference" | "decision" | "technical_knowledge";
  memory_text: string;
  importance_weight?: number;
  created_at: string;
  updated_at: string;
}

export interface ModelInfo {
  id: string;
  name: string;
  description: string;
  badge: string;
  speed: string;
}

export interface ResponsePreferences {
  tone: "balanced" | "professional" | "casual" | "explanatory";
  length: "concise" | "balanced" | "detailed";
}

export interface StreamStatus {
  stage: "memory" | "memory_loaded" | "search" | "search_completed" | "generating" | "idle";
  detail: string;
}

export interface StreamEvent {
  type: string;
  chat?: Chat;
  message?: Message | string;
  token?: string;
  metadata?: Record<string, string | number | boolean | null>;
  stage?: StreamStatus["stage"];
  detail?: string;
  sources?: SourceCitation[];
  chat_id?: string;
  message_id?: string;
  title?: string;
}
