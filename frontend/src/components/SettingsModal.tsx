"use client";

import React, { useState } from "react";
import { Memory } from "@/types";
import { addMemory, deleteMemory, fetchSupabaseStatus } from "@/lib/api";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  memories: Memory[];
  onRefreshMemories: () => void;
  supabaseReady: boolean;
  onRefreshSupabaseStatus: () => void;
  selectedModel: string;
}

export default function SettingsModal({
  isOpen,
  onClose,
  memories,
  onRefreshMemories,
  supabaseReady,
  onRefreshSupabaseStatus,
  selectedModel,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<"memory" | "supabase" | "workspace">("memory");
  const [searchFilter, setSearchFilter] = useState("");
  const [newFactText, setNewFactText] = useState("");
  const [factCategory, setFactCategory] = useState<string>("user_fact");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [checkingSupabase, setCheckingSupabase] = useState(false);
  const [supabaseMsg, setSupabaseMsg] = useState<string | null>(null);
  const [copiedSchema, setCopiedSchema] = useState(false);

  if (!isOpen) return null;

  const filteredMemories = memories.filter((m) =>
    m.memory_text.toLowerCase().includes(searchFilter.toLowerCase())
  );

  const handleAddFact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFactText.trim()) return;
    setIsSubmitting(true);
    try {
      await addMemory(newFactText.trim(), factCategory);
      setNewFactText("");
      onRefreshMemories();
    } catch (err) {
      console.error(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteFact = async (id: string) => {
    try {
      await deleteMemory(id);
      onRefreshMemories();
    } catch (err) {
      console.error(err);
    }
  };

  const handleCheckSupabase = async () => {
    setCheckingSupabase(true);
    try {
      const res = await fetchSupabaseStatus();
      setSupabaseMsg(
        res.message ||
          (res.tables_exist
            ? "All tables verified in Supabase PostgreSQL!"
            : "Tables not detected yet in cloud database.")
      );
      onRefreshSupabaseStatus();
    } catch (err: unknown) {
      setSupabaseMsg(
        "Error connecting: " + (err instanceof Error ? err.message : "Unknown error")
      );
    } finally {
      setCheckingSupabase(false);
    }
  };

  const handleCopySchemaPath = () => {
    navigator.clipboard.writeText("Supabase.sql");
    setCopiedSchema(true);
    setTimeout(() => setCopiedSchema(false), 2000);
  };

  return (
    <div className="settings-modal-ui ionx-modal-enter fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div className="ionx-modal-enter-panel relative w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl bg-surface-container-low border border-white/10 shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="h-14 px-space-md flex items-center justify-between border-b border-white/5 bg-surface-container shadow-[0_1px_0_rgba(255,255,255,0.04)]">
          <div className="flex items-center gap-space-sm">
            <span className="material-symbols-outlined !text-white bg-transparent text-[20px]">
              settings
            </span>
            <span className="font-headline-md text-headline-md text-on-surface font-semibold text-base">
              Workspace Settings & Intelligence
            </span>
          </div>
          <button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            className="flex items-center justify-center w-8 h-8 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined !text-white bg-transparent text-[18px]">close</span>
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center px-space-md border-b border-white/5 bg-surface-container-lowest gap-1">
          <button
            onClick={() => setActiveTab("memory")}
            className={`flex items-center gap-2 py-3 px-3 text-label-md font-label-md border-b-2 transition-colors cursor-pointer ${
              activeTab === "memory"
                ? "border-primary text-primary font-medium"
                : "border-transparent text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <span className="material-symbols-outlined !text-white bg-transparent text-[18px]">psychology</span>
            <span>Memory Brain</span>
            <span className="font-label-mono text-[10px] px-1.5 py-0.2 rounded-full bg-surface-container text-on-surface-variant">
              {memories.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab("supabase")}
            className={`flex items-center gap-2 py-3 px-3 text-label-md font-label-md border-b-2 transition-colors cursor-pointer ${
              activeTab === "supabase"
                ? "border-primary text-primary font-medium"
                : "border-transparent text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <span className="material-symbols-outlined !text-white bg-transparent text-[18px]">database</span>
            <span>Supabase Cloud</span>
            <span
              className={`w-2 h-2 rounded-full ${
                supabaseReady ? "bg-secondary" : "bg-error"
              }`}
            />
          </button>

          <button
            onClick={() => setActiveTab("workspace")}
            className={`flex items-center gap-2 py-3 px-3 text-label-md font-label-md border-b-2 transition-colors cursor-pointer ${
              activeTab === "workspace"
                ? "border-primary text-primary font-medium"
                : "border-transparent text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <span className="material-symbols-outlined !text-white bg-transparent text-[18px]">
              account_circle
            </span>
            <span>Account Settings</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-space-md">
          {activeTab === "memory" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-label-md text-label-md text-on-surface font-semibold">
                    Continuous Cross-Chat Memory
                  </h3>
                  <p className="font-body-sm text-body-sm text-outline">
                    Facts, stack details, and instructions retained across conversations.
                  </p>
                </div>
              </div>

              {/* Add Fact Input */}
              <form
                onSubmit={handleAddFact}
                className="p-3 bg-surface-container rounded-md border border-white/5 space-y-2.5"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newFactText}
                    onChange={(e) => setNewFactText(e.target.value)}
                    placeholder="Teach Ionx something new (e.g. Prefer Next.js App Router & Python FastAPI)..."
                    className="flex-1 bg-surface-container-low px-3 py-1.5 rounded-DEFAULT text-body-sm font-body-sm text-on-surface placeholder:text-outline border border-white/5 focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                  <select
                    value={factCategory}
                    onChange={(e) => setFactCategory(e.target.value)}
                    className="bg-surface-container-low px-2.5 py-1.5 rounded-DEFAULT text-xs text-on-surface border border-white/5 font-label-mono focus:outline-none"
                  >
                    <option value="user_fact">User Fact</option>
                    <option value="preference">Preference</option>
                    <option value="project_context">Project Context</option>
                    <option value="technical_knowledge">Technical Knowledge</option>
                  </select>
                  <button
                    type="submit"
                    disabled={isSubmitting || !newFactText.trim()}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-DEFAULT bg-primary hover:bg-primary-fixed-dim text-on-primary text-label-sm font-label-sm disabled:opacity-40 transition-all cursor-pointer"
                  >
                    <span className="material-symbols-outlined !text-white bg-transparent text-[14px]">add</span>
                    <span>Save</span>
                  </button>
                </div>
              </form>

              {/* Search Memory Bar */}
              <div className="relative flex items-center">
                <span className="material-symbols-outlined !text-white bg-transparent absolute left-2.5 text-[16px]">
                  search
                </span>
                <input
                  type="text"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Filter stored memories..."
                  className="w-full bg-surface-container-lowest pl-8 pr-3 py-1.5 rounded-DEFAULT font-body-sm text-body-sm text-on-surface placeholder:text-outline border border-white/5 focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              {/* Memory List */}
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {filteredMemories.map((mem) => (
                  <div
                    key={mem.id}
                    className="p-3 rounded-md bg-surface-container border border-white/5 flex items-start justify-between gap-3 group hover:border-white/10 transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-label-mono bg-surface-container-high text-primary border border-primary/20">
                          {mem.category}
                        </span>
                        <span className="font-label-mono text-[10px] text-outline">
                          {new Date(mem.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="font-body-sm text-body-sm text-on-surface">
                        {mem.memory_text}
                      </p>
                    </div>
                    <button
                      onClick={() => handleDeleteFact(mem.id)}
                      className="opacity-0 group-hover:opacity-100 p-1 text-on-surface-variant hover:text-error hover:bg-surface-container-high rounded transition-all cursor-pointer"
                      title="Delete memory"
                    >
                      <span className="material-symbols-outlined !text-white bg-transparent text-[16px]">
                        delete
                      </span>
                    </button>
                  </div>
                ))}

                {filteredMemories.length === 0 && (
                  <div className="py-8 text-center text-xs text-outline font-body-sm">
                    No memories recorded yet. Ask Ionx questions to build memory autonomously.
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "supabase" && (
            <div className="space-y-4">
              {/* Status Banner */}
              <div
                className={`p-space-md rounded-md border flex items-center justify-between gap-3 ${
                  supabaseReady
                    ? "bg-secondary-container/20 border-secondary/30 text-secondary"
                    : "bg-surface-container border-white/10 text-on-surface"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`w-3 h-3 rounded-full ${
                      supabaseReady
                        ? "bg-secondary shadow-[0_0_8px_rgba(78,222,163,0.8)]"
                        : "bg-error"
                    }`}
                  />
                  <div>
                    <h4 className="font-label-md text-label-md font-semibold text-on-surface">
                      {supabaseReady
                        ? "Supabase PostgreSQL Connected"
                        : "Supabase Local Storage Mode"}
                    </h4>
                    <p className="font-body-sm text-body-sm text-on-surface-variant">
                      {supabaseReady
                        ? "Chats, messages, and continuous memory synchronize to cloud PostgreSQL."
                        : "App is currently utilizing local storage fallback. Execute Supabase.sql to activate cloud persistence."}
                    </p>
                  </div>
                </div>
                <button
                  onClick={handleCheckSupabase}
                  disabled={checkingSupabase}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-DEFAULT bg-surface-container hover:bg-surface-container-high text-on-surface text-label-sm font-label-sm border border-white/5 transition-all cursor-pointer"
                >
                  <span
                    className={`material-symbols-outlined !text-white bg-transparent text-[14px] ${
                      checkingSupabase ? "animate-spin" : ""
                    }`}
                  >
                    refresh
                  </span>
                  <span>{checkingSupabase ? "Checking..." : "Verify"}</span>
                </button>
              </div>

              {supabaseMsg && (
                <div className="p-2.5 rounded-md bg-surface-container text-xs font-label-mono text-primary border border-primary/20">
                  {supabaseMsg}
                </div>
              )}

              {/* Instructions */}
              <div className="space-y-2">
                <h4 className="font-label-md text-label-md text-on-surface font-semibold">
                  Setup &amp; Migration Instructions
                </h4>
                <div className="p-space-md rounded-md bg-surface-container border border-white/5 space-y-3 font-body-sm text-body-sm text-on-surface-variant">
                  <div className="flex items-center justify-between">
                    <span>1. Open SQL Editor in Supabase Dashboard</span>
                    <a
                      href="https://supabase.com/dashboard/project/laiggaadvvyryzutyton/sql"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline text-xs"
                    >
                      <span>Open Dashboard</span>
                      <span className="material-symbols-outlined !text-white bg-transparent text-[12px]">
                        open_in_new
                      </span>
                    </a>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>2. Copy contents of schema file:</span>
                    <button
                      onClick={handleCopySchemaPath}
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-surface-container-high text-xs font-label-mono text-on-surface cursor-pointer"
                    >
                      <span className="material-symbols-outlined !text-white bg-transparent text-[13px]">
                        {copiedSchema ? "check" : "content_copy"}
                      </span>
                      <span>{copiedSchema ? "Copied 'Supabase.sql'" : "Supabase.sql"}</span>
                    </button>
                  </div>
                  <div>
                    <span>3. Paste and click <strong>RUN</strong> to create tables, triggers &amp; full-text search indexes.</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "workspace" && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-surface-container border border-white/5 flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-primary/30 to-secondary/30 border border-primary/40 flex items-center justify-center text-primary font-bold text-base shadow-sm">
                  R
                </div>
                <div>
                  <h4 className="text-base font-semibold text-on-surface">
                    Regan Dev
                  </h4>
                  <p className="text-xs text-outline font-label-mono">
                    reganddev@gmail.com
                  </p>
                </div>
              </div>

              <div className="rounded-md bg-surface-container border border-white/5 divide-y divide-white/5">
                <div className="flex items-center justify-between gap-4 px-3 py-2.5">
                  <span className="text-xs text-on-surface-variant">Email</span>
                  <span className="text-xs text-on-surface font-label-mono">
                    reganddev@gmail.com
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 px-3 py-2.5">
                  <span className="text-xs text-on-surface-variant">Memory sync</span>
                  <span className="text-xs text-on-surface">
                    {memories.length} memories · {supabaseReady ? "Cloud synced" : "Local storage"}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-label-md text-label-md text-on-surface font-semibold">
                  Engine &amp; Intelligence Stack
                </h4>
                <div className="p-space-md rounded-md bg-surface-container border border-white/5 space-y-2 font-body-sm text-body-sm text-on-surface-variant">
                  <div className="flex items-center justify-between">
                    <span>Active LLM Model</span>
                    <span className="font-label-mono text-xs text-primary font-medium">
                      {selectedModel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Inference Provider</span>
                    <span className="font-label-mono text-xs text-secondary font-medium">
                      Groq LPUs (Ultra-Low Latency)
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Web Intelligence</span>
                    <span className="font-label-mono text-xs text-tertiary font-medium">
                      Tavily Search API
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Vector &amp; Fact Storage</span>
                    <span className="font-label-mono text-xs text-on-surface font-medium">
                      Supabase PostgreSQL (pgvector + FTS)
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="h-12 px-space-md flex items-center justify-end border-t border-white/5 bg-surface-container shadow-[0_-1px_0_rgba(255,255,255,0.04)]">
          <button
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-DEFAULT bg-surface-container-high hover:bg-surface-bright text-on-surface text-label-sm font-label-sm transition-all cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
