"use client";

import React, { useState } from "react";
import { Database, X, RefreshCw, ExternalLink, Check, Copy } from "lucide-react";
import { fetchSupabaseStatus } from "@/lib/api";

interface SupabaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  supabaseReady: boolean;
  onRefreshStatus: () => void;
}

export default function SupabaseModal({
  isOpen,
  onClose,
  supabaseReady,
  onRefreshStatus,
}: SupabaseModalProps) {
  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCopyPath = () => {
    navigator.clipboard.writeText("Supabase.sql");
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleTestNow = async () => {
    setChecking(true);
    try {
      const res = await fetchSupabaseStatus();
      setStatusMsg(res.message || (res.tables_exist ? "All tables detected!" : "Tables not found yet."));
      onRefreshStatus();
    } catch (e: unknown) {
      setStatusMsg(
        "Error connecting to backend: " +
          (e instanceof Error ? e.message : "Unknown error")
      );
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md">
      <div className="relative w-full max-w-xl flex flex-col rounded-2xl bg-surface-container-low border border-white/10 shadow-2xl overflow-hidden animate-fadeIn">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-surface-container">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-secondary/15 border border-secondary/30 text-secondary">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-on-surface">
                Supabase PostgreSQL Setup
              </h2>
              <p className="text-xs text-on-surface-variant">
                Cloud persistence for conversations, messages &amp; memory
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5 text-sm">
          {/* Status Banner */}
          <div
            className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${
              supabaseReady
                ? "bg-secondary-container/20 border-secondary/30 text-on-surface"
                : "bg-error/10 border-error/30 text-on-surface"
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-3 h-3 rounded-full ${
                  supabaseReady ? "bg-secondary shadow-[0_0_8px_rgba(78,222,163,0.6)]" : "bg-error"
                }`}
              />
              <div>
                <p className="font-semibold text-sm text-on-surface">
                  {supabaseReady
                    ? "Supabase Tables Connected & Synchronized"
                    : "Supabase Schema Pending Migration"}
                </p>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  {supabaseReady
                    ? "All chats and cross-chat memory are saving directly to cloud PostgreSQL."
                    : "App is currently utilizing fast local storage while waiting for Supabase tables."}
                </p>
              </div>
            </div>
            <button
              onClick={handleTestNow}
              disabled={checking}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-container-highest border border-white/10 text-xs font-medium text-on-surface transition-colors disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${checking ? "animate-spin" : ""}`}
              />
              <span>Verify</span>
            </button>
          </div>

          {statusMsg && (
            <p className="text-xs px-3 py-2 rounded-lg bg-surface-container border border-white/10 text-on-surface-variant">
              {statusMsg}
            </p>
          )}

          {/* Quick Steps */}
          <div className="space-y-3">
            <h4 className="font-semibold text-xs uppercase tracking-wider text-outline">
              How to upload Supabase.sql manually:
            </h4>
            <ol className="list-decimal pl-5 space-y-2 text-xs text-on-surface-variant">
              <li>
                Open your project in the{" "}
                <a
                  href="https://supabase.com/dashboard/project/laiggaadvvyryzutyton/sql"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline underline-offset-2 inline-flex items-center gap-1 font-medium"
                >
                  Supabase SQL Editor <ExternalLink className="w-3 h-3" />
                </a>
              </li>
              <li>
                Open the file <code className="text-primary bg-surface-container-high px-1.5 py-0.5 rounded border border-white/10 font-mono text-[11px]">Supabase.sql</code> in this project directory.
              </li>
              <li>
                Copy all the SQL code inside and paste it into a new query window in Supabase.
              </li>
              <li>
                Click <strong>RUN</strong>. The tables (<code className="text-on-surface font-mono">chats</code>, <code className="text-on-surface font-mono">messages</code>, <code className="text-on-surface font-mono">memories</code>) and full-text search indexes will be created immediately!
              </li>
              <li>
                Click <strong>Verify</strong> above. The green badge will appear and Supabase cloud sync is activated.
              </li>
            </ol>
          </div>

          <div className="pt-2 flex items-center justify-between">
            <button
              onClick={handleCopyPath}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high border border-white/10 text-xs text-on-surface transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-secondary" />
                  <span className="text-secondary font-medium">Copied file name!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-on-surface-variant" />
                  <span>File: Supabase.sql in root directory</span>
                </>
              )}
            </button>
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-fixed-dim text-on-primary font-semibold text-xs transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}