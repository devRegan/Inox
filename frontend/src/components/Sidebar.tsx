"use client";

import React, { useState } from "react";
import Image from "next/image";
import LocalIcon from "@/components/LocalIcon";
import { AccountProfile, Chat } from "@/types";

interface SidebarProps {
  chats: Chat[];
  currentChatId: string | null;
  onSelectChat: (chatId: string) => void;
  onNewChat: () => void;
  onDeleteChat: (chatId: string) => void;
  onUpdateChatTitle: (chatId: string, newTitle: string) => void;
  onTogglePin: (chatId: string, currentPinned: boolean) => void;
  onToggleArchive: (chatId: string, currentArchived: boolean) => void;
  onExportChat: (chatId: string) => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
  profile: AccountProfile;
  accountEmail: string;
  isOpenMobile: boolean;
  isOpenDesktop: boolean;
  onCloseMobile: () => void;
  onToggleDesktop: () => void;
}

export default function Sidebar({
  chats,
  currentChatId,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  onUpdateChatTitle,
  onTogglePin,
  onToggleArchive,
  onExportChat,
  onOpenSettings,
  onSignOut,
  profile,
  accountEmail,
  isOpenMobile,
  isOpenDesktop,
  onCloseMobile,
  onToggleDesktop,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeMenuChatId, setActiveMenuChatId] = useState<string | null>(null);
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editTitleValue, setEditTitleValue] = useState("");
  const [showArchived, setShowArchived] = useState(false);

  const filteredChats = chats.filter(
    (chat) =>
      Boolean(chat.is_archived) === showArchived &&
      chat.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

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

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpenMobile && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
        />
      )}

      {/* Persistent Left Sidebar */}
      <aside
        className={`ionx-sidebar-ui fixed left-0 top-0 h-full w-64 bg-surface-container-lowest z-50 flex flex-col justify-between border-r border-white/5 select-none ${
          isOpenMobile ? "translate-x-0" : isOpenDesktop ? "-translate-x-full lg:translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex flex-col flex-1 min-h-0">
          {/* Top Brand Header */}
          <div className="h-14 px-space-md flex items-center justify-between border-b border-white/[0.04]">
            <div className="flex items-center gap-2">
              <Image
                alt="Ionx Logo"
                className="h-6 w-6 object-contain rounded-md"
                src="/icons/Ionx.png"
                width={24}
                height={24}
              />
              <span className="text-sm font-semibold tracking-tight text-on-surface">
                Ionx
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={onToggleDesktop}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="hidden lg:flex items-center justify-center w-7 h-7 rounded-md hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined !text-white bg-transparent text-[17px]">dock_to_left</span>
              </button>
              <button
                onClick={onCloseMobile}
                aria-label="Close sidebar"
                className="flex lg:hidden items-center justify-center w-7 h-7 rounded-md hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined !text-white bg-transparent text-[17px]">close</span>
              </button>
            </div>
          </div>

          {/* New Chat & Search Input Cluster */}
          <div className="p-space-md flex flex-col gap-2">
            <button
              onClick={() => {
                onNewChat();
                if (isOpenMobile) onCloseMobile();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-surface-container-high hover:bg-surface-bright text-on-surface transition-colors shadow-sm border border-white/5 cursor-pointer group"
            >
              <div className="flex items-center gap-1.5">
                <span className="material-symbols-outlined !text-white bg-transparent text-[14px]">
                  add
                </span>
                <span className="text-[11px] font-medium">New Chat</span>
              </div>
            </button>

            <div className="relative flex items-center">
              <span className="material-symbols-outlined !text-white bg-transparent absolute left-2.5 text-[15px]">
                search
              </span>
              <input
                className="w-full bg-surface-container-low pl-8 pr-3 py-1.5 rounded-md text-xs text-on-surface placeholder:text-outline/70 focus:outline-none focus:ring-1 focus:ring-primary/40 border border-white/5 transition-colors"
                placeholder="Search chats..."
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <button
              type="button"
              aria-pressed={showArchived}
              onClick={() => setShowArchived((show) => !show)}
              className={`flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                showArchived
                  ? "bg-surface-container-high text-on-surface"
                  : "text-on-surface-variant hover:bg-surface-container-high/60 hover:text-on-surface"
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">
                {showArchived ? "arrow_back" : "archive"}
              </span>
              <span>{showArchived ? "Back to chats" : "Archived chats"}</span>
              {!showArchived && (
                <span className="ml-auto text-[10px] text-outline">
                  {chats.filter((chat) => chat.is_archived).length}
                </span>
              )}
            </button>
          </div>

          {/* Chat Navigation River - Clean Subtle Rounded-md Highlights */}
          <nav className="flex-1 overflow-y-auto px-space-md py-1 flex flex-col gap-1">
            <div className="flex flex-col gap-1">
              {filteredChats.map((chat) => {
                const isActive = chat.id === currentChatId;
                const isEditing = editingChatId === chat.id;

                if (isEditing) {
                  return (
                    <form
                      key={chat.id}
                      onSubmit={(e) => saveEditing(chat.id, e)}
                      className="flex items-center gap-1 rounded-md px-2.5 py-1.5 bg-surface-container-high border border-primary/40"
                    >
                      <input
                        type="text"
                        value={editTitleValue}
                        onChange={(e) => setEditTitleValue(e.target.value)}
                        autoFocus
                        className="w-full bg-transparent text-xs text-on-surface focus:outline-none font-body-sm"
                      />
                      <button
                        type="submit"
                        className="text-secondary hover:text-white p-0.5 cursor-pointer"
                        title="Save"
                      >
                        <span className="material-symbols-outlined !text-white bg-transparent text-[14px]">
                          check
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingChatId(null)}
                        className="text-outline hover:text-white p-0.5 cursor-pointer"
                        title="Cancel"
                      >
                        <span className="material-symbols-outlined !text-white bg-transparent text-[14px]">
                          close
                        </span>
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
                    className={`group relative flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                      isActive
                        ? "bg-surface-container-high text-on-surface font-medium"
                        : "text-on-surface-variant hover:bg-surface-container-high/60 hover:text-on-surface"
                    }`}
                  >
                    <span className="truncate flex-1 pr-1 font-body-sm">
                      {chat.title}
                    </span>

                    {/* Chat Options Button */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveMenuChatId(
                          activeMenuChatId === chat.id ? null : chat.id
                        );
                      }}
                      className={`${
                        chat.is_pinned
                          ? "opacity-100"
                          : isActive
                            ? "opacity-80"
                            : "opacity-0"
                      } group/pin-control group-hover:opacity-100 focus-visible:opacity-100 hover:bg-white/10 p-1 rounded transition-colors shrink-0 flex items-center justify-center cursor-pointer`}
                      title="Chat options"
                      aria-label="Chat options"
                    >
                      {chat.is_pinned && activeMenuChatId !== chat.id ? (
                        <>
                          <LocalIcon
                            icon="pin"
                            className="w-3.5 h-3.5 text-on-surface-variant group-hover/pin-control:hidden group-focus-visible/pin-control:hidden"
                          />
                          <svg
                            aria-hidden="true"
                            className="hidden w-3.5 h-3.5 !text-white bg-transparent group-hover/pin-control:block group-focus-visible/pin-control:block"
                            fill="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"></path>
                          </svg>
                        </>
                      ) : (
                        <svg
                          aria-hidden="true"
                          className="w-3.5 h-3.5 !text-white bg-transparent transition-colors"
                          fill="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"></path>
                        </svg>
                      )}
                    </button>

                    {/* Dropdown Menu */}
                    {activeMenuChatId === chat.id && (
                      <>
                        <div
                          className="fixed inset-0 z-30"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMenuChatId(null);
                          }}
                        />
                        <div className="absolute right-0 top-8 z-40 w-36 rounded-md bg-surface-container-high border border-white/10 shadow-2xl py-1 text-xs text-on-surface">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onExportChat(chat.id);
                              setActiveMenuChatId(null);
                            }}
                            className="w-full text-left px-3 py-1.5 hover:bg-surface-bright flex items-center gap-2 cursor-pointer"
                          >
                            <span className="material-symbols-outlined !text-white bg-transparent text-[13px]">
                              download
                            </span>
                            <span>Export Markdown</span>
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onTogglePin(chat.id, chat.is_pinned);
                              setActiveMenuChatId(null);
                            }}
                            className="w-full text-left px-3 py-1.5 hover:bg-surface-bright flex items-center gap-2 cursor-pointer"
                          >
                            <span className="material-symbols-outlined !text-white bg-transparent text-[13px]">
                              {chat.is_pinned ? "keep_off" : "keep"}
                            </span>
                            <span>{chat.is_pinned ? "Unpin" : "Pin"}</span>
                          </button>
                          <button
                            onClick={(e) => startEditing(chat, e)}
                            className="w-full text-left px-3 py-1.5 hover:bg-surface-bright flex items-center gap-2 cursor-pointer"
                          >
                            <span className="material-symbols-outlined !text-white bg-transparent text-[13px]">
                              edit
                            </span>
                            <span>Rename</span>
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleArchive(chat.id, Boolean(chat.is_archived));
                              setActiveMenuChatId(null);
                            }}
                            className="w-full text-left px-3 py-1.5 hover:bg-surface-bright flex items-center gap-2 cursor-pointer"
                          >
                            <span className="material-symbols-outlined !text-white bg-transparent text-[13px]">
                              {chat.is_archived ? "unarchive" : "archive"}
                            </span>
                            <span>{chat.is_archived ? "Restore" : "Archive"}</span>
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteChat(chat.id);
                              setActiveMenuChatId(null);
                            }}
                            className="w-full text-left px-3 py-1.5 hover:bg-error-container text-error flex items-center gap-2 cursor-pointer"
                          >
                            <span className="material-symbols-outlined !text-white bg-transparent text-[13px]">
                              delete
                            </span>
                            <span>Delete</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}

              {filteredChats.length === 0 && (
                <div className="py-8 text-center text-xs text-outline font-body-sm">
                  {showArchived ? "No archived conversations." : "No conversations yet."}
                </div>
              )}
            </div>
          </nav>
        </div>

        {/* Bottom Profile Footer: Single Clean Regan Dev Account Card (NO OVERLAPS) */}
        <div className="p-space-md border-t border-white/[0.04] bg-surface-container-lowest">
          <div className="flex items-center justify-between gap-2">
            <div
              className="flex items-center gap-2.5 min-w-0 flex-1"
            >
              {/* Single Monogram Avatar for Regan Dev */}
              {profile.avatarDataUrl ? (
                <Image
                  src={profile.avatarDataUrl}
                  alt=""
                  width={32}
                  height={32}
                  unoptimized
                  className="h-8 w-8 shrink-0 rounded-md border border-white/10 object-cover shadow-sm"
                />
              ) : (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/10 bg-surface-container-high text-xs font-bold text-primary shadow-sm">
                  {(profile.displayName.trim()[0] || "U").toUpperCase()}
                </div>
              )}

              <div className="flex flex-col min-w-0 flex-1">
                <span className="text-xs font-semibold text-on-surface truncate">
                  {profile.displayName || "Your profile"}
                </span>
                <span className="truncate text-[10px] text-outline">
                  {accountEmail}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                onClick={onOpenSettings}
                aria-label="Workspace settings"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface"
                title="Workspace settings"
              >
                <span className="material-symbols-outlined !text-white bg-transparent text-[16px]">
                  settings
                </span>
              </button>
              <button
                onClick={onSignOut}
                aria-label="Sign out"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface"
                title="Sign out"
              >
                <span className="material-symbols-outlined !text-white bg-transparent text-[16px]">
                  logout
                </span>
              </button>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
