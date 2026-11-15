"use client";

import React, { memo, useState } from "react";
import Image from "next/image";
import {
  Check,
  ChevronDown,
  Download,
  Edit3,
  MessageSquare,
  Moon,
  MoreHorizontal,
  PanelLeftClose,
  Pin,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { AccountProfile, AppTheme, Chat } from "@/types";

interface SidebarProps {
  chats: Chat[];
  currentChatId: string | null;
  onSelectChat: (chatId: string) => void;
  onNewChat: () => void;
  onNewTemporaryChat: () => void;
  onDeleteChat: (chatId: string) => void;
  onUpdateChatTitle: (chatId: string, newTitle: string) => void;
  onTogglePin: (chatId: string, currentPinned: boolean) => void;
  onExportChat: (chatId: string) => void;
  onOpenSettings: () => void;
  profile: AccountProfile;
  accountEmail: string;
  isOpenMobile: boolean;
  isOpenDesktop: boolean;
  onCloseMobile: () => void;
  onToggleDesktop: () => void;
  theme?: AppTheme;
  onToggleTheme?: () => void;
}

function Sidebar({
  chats,
  currentChatId,
  onSelectChat,
  onNewChat,
  onNewTemporaryChat,
  onDeleteChat,
  onUpdateChatTitle,
  onTogglePin,
  onExportChat,
  onOpenSettings,
  profile,
  accountEmail,
  isOpenMobile,
  isOpenDesktop,
  onCloseMobile,
  onToggleDesktop,
  theme = "dark",
  onToggleTheme,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeMenuChatId, setActiveMenuChatId] = useState<string | null>(null);
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editTitleValue, setEditTitleValue] = useState("");
  const [pinnedChatsOpen, setPinnedChatsOpen] = useState(true);
  const [allChatsOpen, setAllChatsOpen] = useState(true);

  const filteredChats = chats.filter((chat) =>
    chat.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const pinnedChats = filteredChats.filter((chat) => chat.is_pinned);
  const regularChats = filteredChats.filter((chat) => !chat.is_pinned);

  const startEditing = (chat: Chat, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingChatId(chat.id);
    setEditTitleValue(chat.title);
    setActiveMenuChatId(null);
  };

  const saveEditing = (chatId: string, e: React.FormEvent | React.MouseEvent) => {
    e.stopPropagation();
    if (editTitleValue.trim()) {
      onUpdateChatTitle(chatId, editTitleValue.trim());
    }
    setEditingChatId(null);
  };

  const renderChatItem = (chat: Chat) => {
    const isSelected = currentChatId === chat.id;
    const isMenuOpen = activeMenuChatId === chat.id;
    const isEditing = editingChatId === chat.id;

    if (isEditing) {
      return (
        <form
          key={chat.id}
          onSubmit={(e) => saveEditing(chat.id, e)}
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-surface-container-highest border border-primary/40"
        >
          <input
            type="text"
            value={editTitleValue}
            onChange={(e) => setEditTitleValue(e.target.value)}
            className="flex-1 bg-transparent text-xs text-on-surface focus:outline-none"
            autoFocus
            onBlur={(e) => saveEditing(chat.id, e)}
          />
          <button
            type="submit"
            className="p-1 hover:text-emerald-400 text-on-surface-variant cursor-pointer"
            title="Save title"
          >
            <Check className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setEditingChatId(null);
            }}
            className="p-1 hover:text-rose-400 text-on-surface-variant cursor-pointer"
            title="Cancel"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </form>
      );
    }

    return (
      <div
        key={chat.id}
        onClick={() => {
          onSelectChat(chat.id);
          if (isOpenMobile) onCloseMobile();
        }}
        className={`group relative flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium cursor-pointer transition-all ${
          isSelected
            ? "bg-primary/10 text-primary border border-primary/25 shadow-sm font-semibold"
            : "text-on-surface/80 hover:bg-surface-container-high/60 hover:text-on-surface"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {chat.is_pinned ? (
            <Pin className="w-3.5 h-3.5 shrink-0 text-amber-400/90 fill-amber-400/20" />
          ) : (
            <MessageSquare className={`w-3.5 h-3.5 shrink-0 ${isSelected ? "text-primary" : "text-on-surface-variant/70"}`} />
          )}
          <span className="truncate">{chat.title}</span>
        </div>

        {/* Hover / Active Actions */}
        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setActiveMenuChatId(isMenuOpen ? null : chat.id);
            }}
            className="p-1 rounded-md hover:bg-white/10 text-on-surface-variant hover:text-on-surface cursor-pointer"
            title="More actions"
          >
            <MoreHorizontal className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Popover Actions Menu */}
        {isMenuOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-2 top-full mt-1 w-44 rounded-xl border border-outline bg-surface-container-highest/95 p-1.5 shadow-2xl backdrop-blur-xl z-50 text-xs text-on-surface"
          >
            <button
              onClick={(e) => {
                e.stopPropagation();
                onTogglePin(chat.id, Boolean(chat.is_pinned));
                setActiveMenuChatId(null);
              }}
              className="flex w-full items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <Pin className="w-3.5 h-3.5 text-amber-400" />
              <span>{chat.is_pinned ? "Unpin chat" : "Pin chat"}</span>
            </button>

            <button
              onClick={(e) => startEditing(chat, e)}
              className="flex w-full items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5 text-primary" />
              <span>Rename</span>
            </button>

            <button
              onClick={(e) => {
                e.stopPropagation();
                onExportChat(chat.id);
                setActiveMenuChatId(null);
              }}
              className="flex w-full items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              <span>Export as Markdown</span>
            </button>

            <div className="my-1 border-t border-white/5" />

            <button
              onClick={(e) => {
                e.stopPropagation();
                onDeleteChat(chat.id);
                setActiveMenuChatId(null);
              }}
              className="flex w-full items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-rose-500/10 text-rose-400 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpenMobile && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden animate-fade-in"
        />
      )}

      {/* Persistent Left Sidebar */}
      <aside
        className={`ionx-sidebar-ui fixed left-0 top-0 h-full w-64 z-50 flex flex-col justify-between select-none transition-transform duration-300 ease-out ${
          isOpenMobile
            ? "translate-x-0"
            : isOpenDesktop
            ? "-translate-x-full lg:translate-x-0"
            : "-translate-x-full"
        }`}
      >
        <div className="flex flex-col flex-1 min-h-0">
          {/* Header Brand */}
          <div className="h-14 px-4 flex items-center justify-between border-b border-outline">
            <div className="flex items-center gap-2.5">
              <div className="relative flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-tr from-indigo-500/25 via-primary/20 to-emerald-500/20 ring-1 ring-white/10 shadow-sm">
                <Image
                  alt="Ionx Logo"
                  className="h-5 w-5 object-contain"
                  src="/icons/Ionx.png"
                  width={20}
                  height={20}
                  priority
                />
              </div>
              <div className="flex flex-col">
                <span className="text-sm font-bold tracking-tight text-on-surface">
                  Ionx
                </span>
                <span className="text-[10px] font-mono tracking-widest uppercase text-on-surface-variant font-medium">
                  AI WORKSPACE
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={onToggleDesktop}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="hidden lg:flex items-center justify-center w-7 h-7 rounded-lg hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-all cursor-pointer"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
              <button
                onClick={onCloseMobile}
                aria-label="Close sidebar"
                className="flex lg:hidden items-center justify-center w-7 h-7 rounded-lg hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Action Buttons: New Chat & Temporary */}
          <div className="p-3 space-y-2">
            <button
              onClick={() => {
                onNewChat();
                if (isOpenMobile) onCloseMobile();
              }}
              title="New Chat (⌘K)"
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white font-medium text-xs shadow-md shadow-indigo-500/20 hover:shadow-indigo-500/35 transition-all cursor-pointer active:scale-98"
            >
              <div className="flex items-center gap-2">
                <Plus className="w-4 h-4" />
                <span>New Conversation</span>
              </div>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-black/20 text-[10px] font-mono text-white/80">
                ⌘K
              </kbd>
            </button>

            <button
              onClick={() => {
                onNewTemporaryChat();
                if (isOpenMobile) onCloseMobile();
              }}
              title="Start a temporary chat that won't be saved"
              className="w-full flex items-center gap-2 px-3.5 py-2 rounded-xl border border-dashed border-outline hover:border-amber-400/40 hover:bg-amber-400/5 text-on-surface-variant hover:text-amber-400 text-xs font-medium transition-all cursor-pointer"
            >
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>Temporary Chat</span>
            </button>

            {/* Search Filter */}
            <div className="relative mt-2">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant/60" />
              <input
                type="text"
                placeholder="Search conversations..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-surface-container/60 hover:bg-surface-container border border-outline text-xs text-on-surface placeholder:text-on-surface-variant/50 focus:outline-none focus:border-primary/50 transition-all"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface p-0.5 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* Chat Lists River */}
          <div className="flex-1 overflow-y-auto px-2 space-y-4 py-1">
            {/* Pinned Chats */}
            {pinnedChats.length > 0 && (
              <div>
                <button
                  onClick={() => setPinnedChatsOpen(!pinnedChatsOpen)}
                  className="w-full flex items-center justify-between px-2.5 py-1 text-[11px] font-semibold text-on-surface-variant/70 uppercase tracking-wider hover:text-on-surface cursor-pointer"
                >
                  <div className="flex items-center gap-1.5">
                    <Pin className="w-3 h-3 text-amber-400" />
                    <span>PINNED ({pinnedChats.length})</span>
                  </div>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-200 ${
                      pinnedChatsOpen ? "rotate-0" : "-rotate-90"
                    }`}
                  />
                </button>
                {pinnedChatsOpen && (
                  <div className="mt-1 space-y-0.5">
                    {pinnedChats.map(renderChatItem)}
                  </div>
                )}
              </div>
            )}

            {/* Regular Chats */}
            <div>
              <button
                onClick={() => setAllChatsOpen(!allChatsOpen)}
                className="w-full flex items-center justify-between px-2.5 py-1 text-[11px] font-semibold text-on-surface-variant/70 uppercase tracking-wider hover:text-on-surface cursor-pointer"
              >
                <div className="flex items-center gap-1.5">
                  <MessageSquare className="w-3 h-3 text-primary" />
                  <span>CHATS ({regularChats.length})</span>
                </div>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    allChatsOpen ? "rotate-0" : "-rotate-90"
                  }`}
                />
              </button>
              {allChatsOpen && (
                <div className="mt-1 space-y-0.5">
                  {regularChats.length === 0 ? (
                    <div className="px-3 py-4 text-center text-xs text-on-surface-variant/60">
                      {searchQuery ? "No matching conversations" : "No conversations yet"}
                    </div>
                  ) : (
                    regularChats.map(renderChatItem)
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* User Identity & Utility Footer */}
        <div className="p-3 border-t border-outline bg-surface-container-low/40">
          <div className="flex items-center justify-between p-1.5 rounded-xl bg-surface-container/60 border border-outline">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              {profile.avatarDataUrl ? (
                <Image
                  src={profile.avatarDataUrl}
                  alt={profile.displayName}
                  width={30}
                  height={30}
                  unoptimized
                  className="h-7 w-7 shrink-0 rounded-lg border border-outline object-cover shadow-sm"
                />
              ) : (
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-xs font-bold text-primary shadow-sm">
                  {(profile.displayName.trim()[0] || "U").toUpperCase()}
                </div>
              )}

              <div className="flex flex-col min-w-0 flex-1">
                <span className="text-xs font-semibold text-on-surface truncate">
                  {profile.displayName || "User"}
                </span>
                <span className="truncate text-[10px] text-on-surface-variant">
                  {accountEmail}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-0.5">
              {/* Direct Theme Switcher Button */}
              {onToggleTheme && (
                <button
                  type="button"
                  onClick={onToggleTheme}
                  aria-label="Toggle theme"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-all"
                  title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
                >
                  {theme === "dark" ? (
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                  ) : (
                    <Moon className="w-3.5 h-3.5 text-indigo-400" />
                  )}
                </button>
              )}

              {/* Settings Button */}
              <button
                onClick={onOpenSettings}
                aria-label="Workspace settings"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-all"
                title="Settings"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

export default memo(Sidebar);
