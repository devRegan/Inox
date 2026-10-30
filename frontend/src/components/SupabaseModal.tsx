"use client";

import React, { useState } from "react";
import LocalIcon from "@/components/LocalIcon";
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
      <div className="relative w-full max-w-xl flex flex-col rounded-2xl bg-[#0f1422] border border-white/10 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#141a2c]">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
              <LocalIcon icon="database" className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">
                Supabase PostgreSQL Setup
              </h2>
              <p className="text-xs text-slate-400">
                Cloud persistence for conversations, messages & memory
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <LocalIcon icon="x" className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5 text-sm">
          {/* Status Banner */}
          <div
            className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${
              supabaseReady
                ? "bg-emerald-950/30 border-emerald-500/30 text-emerald-200"
                : "bg-amber-950/30 border-amber-500/30 text-amber-200"
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-3 h-3 rounded-full ${
                  supabaseReady ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
              <div>
                <p className="font-semibold text-sm">
                  {supabaseReady
                    ? "Supabase Tables Connected & Synchronized"
                    : "Supabase Schema Pending Migration"}
                </p>
                <p className="text-xs opacity-80 mt-0.5">
                  {supabaseReady
                    ? "All chats and cross-chat memory are saving directly to cloud PostgreSQL."
                    : "App is currently utilizing fast local storage while waiting for Supabase tables."}
                </p>
              </div>
            </div>
            <button
              onClick={handleTestNow}
              disabled={checking}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors"
            >
              <LocalIcon
                icon="refresh-cw"
                className="w-3.5 h-3.5"
              />
              <span>Verify</span>
            </button>
          </div>

          {statusMsg && (
            <p className="text-xs px-3 py-2 rounded-lg bg-black/40 border border-white/5 text-slate-300">
              {statusMsg}
            </p>
          )}

          {/* Quick Steps */}
          <div className="space-y-3">
            <h4 className="font-semibold text-white text-xs uppercase tracking-wider text-slate-400">
              How to upload Supabase.sql manually:
            </h4>
            <ol className="list-decimal pl-5 space-y-2 text-xs text-slate-300">
              <li>
                Open your project in the{" "}
                <a
                  href="https://supabase.com/dashboard/project/laiggaadvvyryzutyton/sql"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cyan-400 hover:text-cyan-300 underline underline-offset-2 inline-flex items-center gap-1 font-medium"
                >
                  Supabase SQL Editor <LocalIcon icon="external-link" className="w-3 h-3" />
                </a>
              </li>
              <li>
                Open the file <code className="text-cyan-300 bg-white/10 px-1.5 py-0.5 rounded">Supabase.sql</code> in this project directory.
              </li>
              <li>
                Copy all the SQL code inside and paste it into a new query window in Supabase.
              </li>
              <li>
                Click <strong>RUN</strong>. The tables (<code className="text-slate-300">chats</code>, <code className="text-slate-300">messages</code>, <code className="text-slate-300">memories</code>) and full-text search indexes will be created immediately!
              </li>
              <li>
                Click <strong>Verify</strong> above. The green badge will appear and Supabase cloud sync is activated.
              </li>
            </ol>
          </div>

          <div className="pt-2 flex items-center justify-between">
            <button
              onClick={handleCopyPath}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 transition-colors"
            >
              {copied ? (
                <>
                  <LocalIcon icon="check" className="w-4 h-4 text-emerald-400" />
                  <span className="text-emerald-400">Copied file name!</span>
                </>
              ) : (
                <>
                  <LocalIcon icon="copy" className="w-4 h-4 text-slate-400" />
                  <span>File: Supabase.sql in root directory</span>
                </>
              )}
            </button>
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
