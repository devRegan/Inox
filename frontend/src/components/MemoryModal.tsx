"use client";

import React, { useState } from "react";
import { Memory } from "@/types";
import { addMemory, deleteMemory } from "@/lib/api";
import LocalIcon from "@/components/LocalIcon";

interface MemoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  memories: Memory[];
  onRefresh: () => void;
  accountEmail: string;
}

export default function MemoryModal({
  isOpen,
  onClose,
  memories,
  onRefresh,
  accountEmail,
}: MemoryModalProps) {
  const [filter, setFilter] = useState("");
  const [newText, setNewText] = useState("");
  const [category, setCategory] = useState<string>("user_fact");
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const filteredMemories = memories.filter((m) =>
    m.memory_text.toLowerCase().includes(filter.toLowerCase())
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newText.trim()) return;
    setIsSubmitting(true);
    try {
      await addMemory(newText.trim(), category);
      setNewText("");
      onRefresh();
    } catch (err) {
      console.error(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteMemory(id);
      onRefresh();
    } catch (err) {
      console.error(err);
    }
  };

  const getCategoryBadge = (cat: string) => {
    switch (cat) {
      case "project_context":
        return "bg-cyan-500/20 text-cyan-300 border-cyan-500/30";
      case "preference":
        return "bg-purple-500/20 text-purple-300 border-purple-500/30";
      case "technical_knowledge":
        return "bg-blue-500/20 text-blue-300 border-blue-500/30";
      default:
        return "bg-emerald-500/20 text-emerald-300 border-emerald-500/30";
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
      <div className="relative w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl bg-[#0f1422] border border-white/10 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#141a2c]">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
              <LocalIcon icon="brain" className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                Ionx Continuous Memory & Knowledge
              </h2>
              <p className="text-xs text-slate-400">
                Facts, preferences & project intelligence stored in Supabase across all chats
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

        {/* Add Memory Form */}
        <form
          onSubmit={handleAdd}
          className="p-4 border-b border-white/10 bg-[#121727]/80 flex flex-col gap-3"
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Add custom persistent memory fact (e.g. Always use TypeScript and async FastAPI)..."
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              className="flex-1 px-3.5 py-2 text-sm rounded-xl bg-white/5 border border-white/10 text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 transition-colors"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl bg-[#182033] border border-white/10 text-slate-200 focus:outline-none focus:border-cyan-500 cursor-pointer"
            >
              <option value="user_fact">User Fact</option>
              <option value="project_context">Project Context</option>
              <option value="preference">Preference</option>
              <option value="technical_knowledge">Tech Stack</option>
            </select>
            <button
              type="submit"
              disabled={isSubmitting || !newText.trim()}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <LocalIcon icon="plus" className="w-4 h-4" />
              <span>Add</span>
            </button>
          </div>
        </form>

        {/* Search Filter */}
        <div className="px-6 py-2.5 bg-[#0e121e] border-b border-white/5 flex items-center gap-2 text-xs text-slate-400">
          <LocalIcon icon="search" className="w-4 h-4 text-slate-500" />
          <input
            type="text"
            placeholder="Search learned memories..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="w-full bg-transparent border-none text-slate-200 placeholder:text-slate-500 focus:outline-none text-xs"
          />
          <span className="text-[11px] text-slate-500 whitespace-nowrap">
            {filteredMemories.length} item{filteredMemories.length !== 1 ? "s" : ""}
          </span>
        </div>

        {/* Memory Items List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {filteredMemories.length === 0 ? (
            <div className="py-12 text-center text-slate-500 text-sm flex flex-col items-center justify-center gap-2">
              <LocalIcon
                icon="database"
                className="w-8 h-8 opacity-40 text-cyan-400"
              />
              <p>No memories match your query.</p>
              <p className="text-xs text-slate-600">
                Ionx automatically learns facts and project context as you chat!
              </p>
            </div>
          ) : (
            filteredMemories.map((mem) => (
              <div
                key={mem.id}
                className="group flex items-start justify-between gap-3 p-3.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/5 transition-colors"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getCategoryBadge(
                        mem.category
                      )}`}
                    >
                      {mem.category.replace("_", " ").toUpperCase()}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {new Date(mem.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-sm text-slate-200 font-normal leading-relaxed">
                    {mem.memory_text}
                  </p>
                </div>
                <button
                  onClick={() => handleDelete(mem.id)}
                  className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                  title="Delete memory"
                >
                  <LocalIcon icon="trash" className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-white/10 bg-[#121624] text-[11px] text-slate-400 flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            Connected user: <strong className="text-slate-300">{accountEmail}</strong>
          </span>
          <span className="text-slate-500">Auto-synced with Supabase PostgreSQL</span>
        </div>
      </div>
    </div>
  );
}
