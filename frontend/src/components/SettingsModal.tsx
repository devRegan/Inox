"use client";

import React, { useState } from "react";
import Image from "next/image";
import { AccountProfile, AppTheme, Memory } from "@/types";
import {
  addMemory,
  deleteMemory,
  fetchSupabaseStatus,
} from "@/lib/api";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSignOut: () => void;
  onDeleteAccount: () => Promise<void>;
  memories: Memory[];
  onRefreshMemories: () => void;
  supabaseReady: boolean;
  onRefreshSupabaseStatus: () => void;
  selectedModel: string;
  profile: AccountProfile;
  accountEmail: string;
  onProfileChange: (profile: AccountProfile) => boolean;
  onAvatarUpload: (file: File) => Promise<string>;
  onAvatarRemove: () => Promise<string>;
  theme: AppTheme;
  onThemeChange: (theme: AppTheme) => boolean;
}

export default function SettingsModal({
  isOpen,
  onClose,
  onSignOut,
  onDeleteAccount,
  memories,
  onRefreshMemories,
  supabaseReady,
  onRefreshSupabaseStatus,
  selectedModel,
  profile,
  accountEmail,
  onProfileChange,
  onAvatarUpload,
  onAvatarRemove,
  theme,
  onThemeChange,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<
    "overview" | "profile" | "account" | "appearance" | "memory" | "supabase"
  >("overview");
  const [newFactText, setNewFactText] = useState("");
  const [factCategory, setFactCategory] = useState<string>("user_fact");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [checkingSupabase, setCheckingSupabase] = useState(false);
  const [supabaseMsg, setSupabaseMsg] = useState<string | null>(null);
  const [copiedSchema, setCopiedSchema] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileDraft, setProfileDraft] = useState(profile);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [themeError, setThemeError] = useState<string | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [accountDeleteError, setAccountDeleteError] = useState<string | null>(null);

  if (!isOpen) return null;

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

  const handleAvatarSelection = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setProfileError("Choose a PNG, JPEG, or WebP profile image.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setProfileError("Profile images must be 2 MB or smaller.");
      return;
    }
    setIsUploadingAvatar(true);
    try {
      const avatarDataUrl = await onAvatarUpload(file);
      setProfileDraft((current) => ({ ...current, avatarDataUrl }));
      setProfileError(null);
      setProfileSaved(false);
    } catch (error) {
      console.error("Could not upload profile photo:", error);
      setProfileError(
        error instanceof Error ? error.message : "Could not upload your profile photo."
      );
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleAvatarRemoval = async () => {
    setIsUploadingAvatar(true);
    try {
      const avatarDataUrl = await onAvatarRemove();
      setProfileDraft((current) => ({ ...current, avatarDataUrl }));
      setProfileError(null);
      setProfileSaved(false);
    } catch (error) {
      console.error("Could not remove profile photo:", error);
      const message =
        error instanceof Error ? error.message : "Could not remove your profile photo.";
      if (message.startsWith("Profile photo was reset,")) {
        setProfileDraft((current) => ({ ...current, avatarDataUrl: "" }));
      }
      setProfileError(
        message
      );
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const updateProfileField = (field: keyof AccountProfile, value: string) => {
    setProfileDraft((current) => ({ ...current, [field]: value }));
    setProfileError(null);
    setProfileSaved(false);
  };

  const handleProfileSave = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!onProfileChange(profileDraft)) {
      setProfileError("Could not save profile changes in this browser.");
      setProfileSaved(false);
      return;
    }
    setProfileError(null);
    setProfileSaved(true);
  };

  const handleAccountDeletion = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (deleteConfirmation !== "Yes delete account") return;
    setIsDeletingAccount(true);
    setAccountDeleteError(null);
    try {
      await onDeleteAccount();
    } catch (error) {
      console.error("Could not delete account:", error);
      setAccountDeleteError(
        error instanceof Error ? error.message : "Could not delete your account."
      );
      setIsDeletingAccount(false);
    }
  };

  const profileChanged =
    JSON.stringify(profileDraft) !== JSON.stringify(profile);

  return (
    <div className="settings-modal-ui fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="relative flex h-[min(760px,92dvh)] max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-surface-container-low shadow-2xl"
      >
        <header className="flex shrink-0 items-center justify-between border-b border-white/10 bg-surface-container px-5 py-3.5 sm:px-6">
          <div>
            <h2 id="settings-title" className="text-base font-semibold text-on-surface">
              Settings
            </h2>
            <p className="mt-0.5 text-xs text-on-surface-variant">
              Manage your Ionx workspace
            </p>
          </div>
          <button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
              close
            </span>
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <nav
            aria-label="Settings sections"
            className="flex shrink-0 gap-2 overflow-x-auto border-b border-white/10 bg-surface-container-lowest p-3 sm:w-56 sm:flex-col sm:gap-5 sm:overflow-y-auto sm:border-b-0 sm:border-r sm:p-4"
          >
            <div className="min-w-max sm:min-w-0">
              <p className="mb-1.5 hidden px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-outline sm:block">
                Workspace
              </p>
              <button
                type="button"
                aria-current={activeTab === "overview" ? "page" : undefined}
                onClick={() => setActiveTab("overview")}
                className={`flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm ${
                  activeTab === "overview"
                    ? "bg-surface-container-high text-on-surface"
                    : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                }`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                  tune
                </span>
                <span>Overview</span>
              </button>
            </div>
            <div className="min-w-max sm:min-w-0">
              <p className="mb-1.5 hidden px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-outline sm:block">
                Account
              </p>
              <button
                type="button"
                aria-current={activeTab === "profile" ? "page" : undefined}
                onClick={() => setActiveTab("profile")}
                className={`flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm ${
                  activeTab === "profile"
                    ? "bg-surface-container-high text-on-surface"
                    : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                }`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                  account_circle
                </span>
                <span>Profile</span>
              </button>
              <button
                type="button"
                aria-current={activeTab === "account" ? "page" : undefined}
                onClick={() => setActiveTab("account")}
                className={`mt-1 flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm ${
                  activeTab === "account"
                    ? "bg-surface-container-high text-on-surface"
                    : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                }`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                  manage_accounts
                </span>
                <span>Account</span>
              </button>
            </div>
            <div className="min-w-max sm:min-w-0">
              <p className="mb-1.5 hidden px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-outline sm:block">
                Preferences
              </p>
              <button
                type="button"
                aria-current={activeTab === "appearance" ? "page" : undefined}
                onClick={() => setActiveTab("appearance")}
                className={`flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm ${
                  activeTab === "appearance"
                    ? "bg-surface-container-high text-on-surface"
                    : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                }`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                  contrast
                </span>
                <span>Appearance</span>
              </button>
            </div>
            <div className="min-w-max sm:min-w-0">
              <p className="mb-1.5 hidden px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-outline sm:block">
                Data &amp; memory
              </p>
              <button
                type="button"
                aria-current={activeTab === "memory" ? "page" : undefined}
                onClick={() => setActiveTab("memory")}
                className={`flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm ${
                  activeTab === "memory"
                    ? "bg-surface-container-high text-on-surface"
                    : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                }`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                  psychology
                </span>
                <span className="flex-1">Memory</span>
                <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] text-on-surface-variant">
                  {memories.length}
                </span>
              </button>
              <button
                type="button"
                aria-current={activeTab === "supabase" ? "page" : undefined}
                onClick={() => setActiveTab("supabase")}
                className={`mt-1 flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm ${
                  activeTab === "supabase"
                    ? "bg-surface-container-high text-on-surface"
                    : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                }`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                  database
                </span>
                <span className="flex-1">Database</span>
                <span
                  aria-label={supabaseReady ? "Connected" : "Not connected"}
                  className={`h-2 w-2 rounded-full ${
                    supabaseReady ? "bg-secondary" : "bg-error"
                  }`}
                />
              </button>
            </div>
          </nav>

          <section className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-7">
            {activeTab === "overview" && (
              <div className="mx-auto max-w-3xl space-y-6">
                <div>
                  <h3 className="text-lg font-semibold text-on-surface">Workspace overview</h3>
                  <p className="mt-1 text-sm text-on-surface-variant">
                    Your current AI setup and connected services.
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-surface-container p-5">
                  <div className="flex items-start gap-4">
                    <span className="material-symbols-outlined flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      smart_toy
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium uppercase tracking-wide text-on-surface-variant">
                        Active model
                      </p>
                      <p className="mt-1 break-all text-base font-semibold text-on-surface">
                        {selectedModel}
                      </p>
                      <p className="mt-1 text-xs text-on-surface-variant">
                        Change the model from the selector in your chat workspace.
                      </p>
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="mb-3 text-sm font-semibold text-on-surface">
                    Available services
                  </h4>
                  <div className="divide-y divide-white/5 rounded-xl border border-white/10 bg-surface-container">
                    <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                      <div>
                        <p className="text-sm text-on-surface">AI responses</p>
                        <p className="mt-0.5 text-xs text-on-surface-variant">
                          Responses are powered by Groq.
                        </p>
                      </div>
                      <span className="shrink-0 text-xs text-secondary">Available</span>
                    </div>
                    <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                      <div>
                        <p className="text-sm text-on-surface">Web search</p>
                        <p className="mt-0.5 text-xs text-on-surface-variant">
                          Live web results are available from the chat workspace.
                        </p>
                      </div>
                      <span className="shrink-0 text-xs text-secondary">Available</span>
                    </div>
                    <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                      <div>
                        <p className="text-sm text-on-surface">Memory storage</p>
                        <p className="mt-0.5 text-xs text-on-surface-variant">
                          {supabaseReady
                            ? "Your memory is connected to Supabase."
                            : "Your workspace is using local storage."}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 text-xs ${
                          supabaseReady ? "text-secondary" : "text-on-surface-variant"
                        }`}
                      >
                        {supabaseReady ? "Cloud connected" : "Local"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "profile" && (
              <form
                onSubmit={handleProfileSave}
                className="mx-auto max-w-3xl space-y-6"
              >
                <div>
                  <h3 className="text-lg font-semibold text-on-surface">Profile</h3>
                  <p className="mt-1 text-sm text-on-surface-variant">
                    Personalize how your workspace appears on this device.
                  </p>
                </div>

                <div className="flex flex-col gap-5 rounded-xl border border-white/10 bg-surface-container p-5 sm:flex-row sm:items-center">
                  {profileDraft.avatarDataUrl ? (
                    <Image
                      src={profileDraft.avatarDataUrl}
                      alt={`${profileDraft.displayName || "Profile"} avatar`}
                      width={80}
                      height={80}
                      unoptimized
                      className="h-20 w-20 rounded-full border border-white/10 object-cover"
                    />
                  ) : (
                    <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/15 text-2xl font-semibold text-primary">
                      {(profileDraft.displayName.trim()[0] || "U").toUpperCase()}
                    </div>
                  )}
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-on-surface">Profile photo</p>
                    <div className="flex flex-wrap gap-2">
                      <label className={`rounded-lg border border-white/10 bg-surface-container-high px-3 py-2 text-xs text-on-surface hover:bg-surface-container-highest ${isUploadingAvatar ? "cursor-wait opacity-60" : "cursor-pointer"}`}>
                        {isUploadingAvatar ? "Saving photo..." : "Upload image"}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleAvatarSelection}
                          disabled={isUploadingAvatar}
                          className="sr-only"
                          aria-label="Upload profile image"
                        />
                      </label>
                      {profileDraft.avatarDataUrl && (
                        <button
                          type="button"
                          onClick={() => void handleAvatarRemoval()}
                          disabled={isUploadingAvatar}
                          className="rounded-lg px-3 py-2 text-xs text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface disabled:opacity-60"
                        >
                          Reset image
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-outline">PNG, JPEG, or WebP; up to 2 MB.</p>
                  </div>
                </div>

                {profileError && (
                  <p role="alert" className="text-sm text-error">
                    {profileError}
                  </p>
                )}
                {profileSaved && (
                  <p role="status" className="text-sm text-secondary">
                    Profile changes saved.
                  </p>
                )}

                <div className="space-y-4 rounded-xl border border-white/10 bg-surface-container p-5">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-on-surface">Display name</span>
                    <input
                      value={profileDraft.displayName}
                      maxLength={48}
                      onChange={(event) =>
                        updateProfileField("displayName", event.target.value)
                      }
                      className="w-full rounded-lg border border-white/10 bg-surface-container-low px-3 py-2.5 text-sm text-on-surface focus:border-primary focus:outline-none"
                      placeholder="Your name"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-on-surface">Email</span>
                    <input
                      value={accountEmail}
                      readOnly
                      className="w-full cursor-not-allowed rounded-lg border border-white/10 bg-surface-container-low px-3 py-2.5 text-sm text-on-surface-variant"
                    />
                    <span className="block text-[11px] text-outline">
                      Email is managed by your Supabase account.
                    </span>
                  </label>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-on-surface">Role</span>
                      <input
                        value={profileDraft.role}
                        maxLength={80}
                        onChange={(event) => updateProfileField("role", event.target.value)}
                        className="w-full rounded-lg border border-white/10 bg-surface-container-low px-3 py-2.5 text-sm text-on-surface focus:border-primary focus:outline-none"
                        placeholder="e.g. Software developer"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-on-surface">Company or project</span>
                      <input
                        value={profileDraft.company}
                        maxLength={80}
                        onChange={(event) => updateProfileField("company", event.target.value)}
                        className="w-full rounded-lg border border-white/10 bg-surface-container-low px-3 py-2.5 text-sm text-on-surface focus:border-primary focus:outline-none"
                        placeholder="Your team or project"
                      />
                    </label>
                  </div>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-on-surface">Location</span>
                    <input
                      value={profileDraft.location}
                      maxLength={80}
                      onChange={(event) => updateProfileField("location", event.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-surface-container-low px-3 py-2.5 text-sm text-on-surface focus:border-primary focus:outline-none"
                      placeholder="City or time zone"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-on-surface">About</span>
                    <textarea
                      value={profileDraft.bio}
                      maxLength={280}
                      rows={3}
                      onChange={(event) => updateProfileField("bio", event.target.value)}
                      className="w-full resize-y rounded-lg border border-white/10 bg-surface-container-low px-3 py-2.5 text-sm text-on-surface focus:border-primary focus:outline-none"
                      placeholder="A short bio for your workspace..."
                    />
                    <span className="block text-right text-[11px] text-outline">
                      {profileDraft.bio.length}/280
                    </span>
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-on-surface">Website</span>
                    <input
                      type="url"
                      value={profileDraft.website}
                      maxLength={200}
                      onChange={(event) => updateProfileField("website", event.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-surface-container-low px-3 py-2.5 text-sm text-on-surface focus:border-primary focus:outline-none"
                      placeholder="https://example.com"
                    />
                  </label>
                </div>
                <p className="text-xs text-outline">
                  Your photo is stored in your Supabase account. Other profile details stay on this device until saved.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileDraft(profile);
                      setProfileError(null);
                      setProfileSaved(false);
                    }}
                    disabled={!profileChanged || isUploadingAvatar}
                    className="rounded-lg border border-white/10 px-4 py-2 text-sm text-on-surface-variant hover:bg-surface-container-high disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Discard
                  </button>
                  <button
                    type="submit"
                    disabled={!profileChanged || isUploadingAvatar}
                    className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-fixed-dim disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Save changes
                  </button>
                </div>
              </form>
            )}

            {activeTab === "account" && (
              <div className="mx-auto max-w-3xl space-y-6">
                <div>
                  <h3 className="text-lg font-semibold text-on-surface">Account</h3>
                  <p className="mt-1 text-sm text-on-surface-variant">
                    Permanently remove your Ionx account and its data.
                  </p>
                </div>

                <section className="space-y-4 rounded-xl border border-error/30 bg-error/5 p-5">
                  <div>
                    <h4 className="text-sm font-semibold text-error">Delete account</h4>
                    <p className="mt-2 text-sm leading-6 text-on-surface-variant">
                      This permanently deletes your Supabase sign-in, profile, conversations,
                      messages, memories, and stored profile photo. This action cannot be undone.
                    </p>
                  </div>

                  <form onSubmit={(event) => void handleAccountDeletion(event)} className="space-y-3">
                    <label className="block space-y-1.5">
                      <span className="text-sm text-on-surface">
                        Type <strong className="text-error">Yes delete account</strong> to confirm.
                      </span>
                      <input
                        type="text"
                        autoComplete="off"
                        spellCheck={false}
                        value={deleteConfirmation}
                        onChange={(event) => {
                          setDeleteConfirmation(event.target.value);
                          setAccountDeleteError(null);
                        }}
                        disabled={isDeletingAccount}
                        className="w-full rounded-lg border border-white/10 bg-surface-container-low px-3 py-2.5 text-sm text-on-surface focus:border-error focus:outline-none disabled:opacity-60"
                        aria-label="Account deletion confirmation"
                      />
                    </label>

                    {accountDeleteError && (
                      <p role="alert" className="text-sm text-error">
                        {accountDeleteError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={
                        deleteConfirmation !== "Yes delete account" || isDeletingAccount
                      }
                      className="flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-error px-4 py-2.5 text-sm font-semibold text-on-error transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {isDeletingAccount ? "Deleting account..." : "Delete my account"}
                    </button>
                  </form>
                </section>
              </div>
            )}

            {activeTab === "appearance" && (
              <div className="mx-auto max-w-3xl space-y-6">
                <div>
                  <h3 className="text-lg font-semibold text-on-surface">Appearance</h3>
                  <p className="mt-1 text-sm text-on-surface-variant">
                    Choose how Ionx looks on this device.
                  </p>
                </div>
                <fieldset className="space-y-3">
                  <legend className="text-sm font-medium text-on-surface">Theme</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(["dark", "light"] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={theme === option}
                        onClick={() =>
                          setThemeError(
                            onThemeChange(option)
                              ? null
                              : "Could not save the theme preference in this browser."
                          )
                        }
                        className={`flex items-center gap-3 rounded-xl border p-4 text-left capitalize ${
                          theme === option
                            ? "border-primary bg-primary/10 text-on-surface"
                            : "border-white/10 bg-surface-container text-on-surface-variant hover:border-white/20"
                        }`}
                      >
                        <span className="material-symbols-outlined text-xl">
                          {option === "dark" ? "dark_mode" : "light_mode"}
                        </span>
                        <span>
                          <span className="block text-sm font-medium">{option} mode</span>
                          <span className="mt-0.5 block text-xs text-outline">
                            {option === "dark"
                              ? "A darker workspace"
                              : "A brighter workspace"}
                          </span>
                        </span>
                        {theme === option && (
                          <span className="material-symbols-outlined ml-auto text-primary">
                            check_circle
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </fieldset>
                {themeError && (
                  <p role="alert" className="text-sm text-error">
                    {themeError}
                  </p>
                )}
                <p className="text-xs text-outline">
                  Your theme preference is stored in this browser.
                </p>
              </div>
            )}

          {activeTab === "memory" && (
            <div className="mx-auto max-w-3xl space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold text-on-surface">Memory</h3>
                  <p className="mt-1 text-sm text-on-surface-variant">
                    Facts and preferences retained across conversations.
                  </p>
                </div>
                <span className="text-xs text-on-surface-variant">
                  {memories.length} {memories.length === 1 ? "memory" : "memories"}
                </span>
              </div>

              <form
                onSubmit={handleAddFact}
                className="space-y-3 rounded-xl border border-white/10 bg-surface-container p-4"
              >
                <label htmlFor="new-memory" className="block text-sm font-medium text-on-surface">
                  Add a memory
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="new-memory"
                    type="text"
                    value={newFactText}
                    onChange={(e) => setNewFactText(e.target.value)}
                    placeholder="Add a fact, preference, or project detail..."
                    className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-container-low px-3 py-2.5 text-sm text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
                  />
                  <select
                    aria-label="Memory category"
                    value={factCategory}
                    onChange={(e) => setFactCategory(e.target.value)}
                    className="rounded-lg border border-white/10 bg-surface-container-low px-3 py-2.5 text-sm text-on-surface focus:border-primary focus:outline-none"
                  >
                    <option value="user_fact">User Fact</option>
                    <option value="preference">Preference</option>
                    <option value="project_context">Project Context</option>
                    <option value="technical_knowledge">Technical Knowledge</option>
                  </select>
                  <button
                    type="submit"
                    disabled={isSubmitting || !newFactText.trim()}
                    className="flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-on-primary hover:bg-primary-fixed-dim disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                      add
                    </span>
                    Save
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {memories.map((mem) => (
                  <div
                    key={mem.id}
                    className="group flex items-start justify-between gap-3 rounded-xl border border-white/10 bg-surface-container p-4 hover:border-white/20"
                  >
                    <div className="min-w-0 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                          {mem.category}
                        </span>
                        <span className="text-[11px] text-outline">
                          {new Date(mem.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="break-words text-sm leading-6 text-on-surface">
                        {mem.memory_text}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteFact(mem.id)}
                      aria-label="Delete memory"
                      className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-on-surface-variant opacity-100 hover:bg-surface-container-high hover:text-error sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                      title="Delete memory"
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                        delete
                      </span>
                    </button>
                  </div>
                ))}

                {memories.length === 0 && (
                  <div className="rounded-xl border border-dashed border-white/10 px-5 py-12 text-center">
                    <span aria-hidden="true" className="material-symbols-outlined text-3xl text-outline">
                      psychology
                    </span>
                    <p className="mt-2 text-sm text-on-surface-variant">
                      No memories recorded yet.
                    </p>
                    <p className="mt-1 text-xs text-outline">
                      Ionx can build memories as you chat, or you can add one above.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "supabase" && (
            <div className="mx-auto max-w-3xl space-y-6">
              <div>
                <h3 className="text-lg font-semibold text-on-surface">Database</h3>
                <p className="mt-1 text-sm text-on-surface-variant">
                  Check your Supabase connection and manage its setup.
                </p>
              </div>

              <div
                className={`flex flex-col items-start justify-between gap-4 rounded-xl border p-4 sm:flex-row sm:items-center ${
                  supabaseReady
                    ? "border-secondary/30 bg-secondary-container/20"
                    : "border-white/10 bg-surface-container"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`w-3 h-3 rounded-full ${
                      supabaseReady
                        ? "bg-secondary shadow-[0_0_8px_rgba(78,222,163,0.5)]"
                        : "bg-error"
                    }`}
                  />
                  <div>
                    <h4 className="text-sm font-semibold text-on-surface">
                      {supabaseReady
                        ? "Supabase PostgreSQL Connected"
                        : "Supabase Local Storage Mode"}
                    </h4>
                    <p className="mt-1 text-xs leading-5 text-on-surface-variant">
                      {supabaseReady
                        ? "Chats, messages, and continuous memory synchronize to cloud PostgreSQL."
                        : "App is currently utilizing local storage fallback. Execute Supabase.sql to activate cloud persistence."}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCheckSupabase}
                  disabled={checkingSupabase}
                  className="flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-surface-container px-3 py-2 text-sm text-on-surface hover:bg-surface-container-high disabled:cursor-wait disabled:opacity-60"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                    refresh
                  </span>
                  <span>{checkingSupabase ? "Checking..." : "Verify"}</span>
                </button>
              </div>

              {supabaseMsg && (
                <div role="status" className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm text-primary">
                  {supabaseMsg}
                </div>
              )}

              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-on-surface">
                  Setup &amp; Migration Instructions
                </h4>
                <div className="space-y-4 rounded-xl border border-white/10 bg-surface-container p-4 text-sm text-on-surface-variant">
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <span>1. Open the SQL Editor in your Supabase Dashboard.</span>
                    <a
                      href="https://supabase.com/dashboard/project/laiggaadvvyryzutyton/sql"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      <span>Open Dashboard</span>
                      <span aria-hidden="true" className="material-symbols-outlined text-[14px]">
                        open_in_new
                      </span>
                    </a>
                  </div>
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <span>2. Copy the contents of the schema file.</span>
                    <button
                      type="button"
                      onClick={handleCopySchemaPath}
                      className="flex w-fit cursor-pointer items-center gap-2 rounded-lg bg-surface-container-high px-3 py-2 text-xs text-on-surface hover:bg-surface-container-highest"
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[15px]">
                        {copiedSchema ? "check" : "content_copy"}
                      </span>
                      <span>{copiedSchema ? "Copied 'Supabase.sql'" : "Supabase.sql"}</span>
                    </button>
                  </div>
                  <div className="leading-5">
                    3. Paste the SQL into the editor and click <strong className="text-on-surface">RUN</strong> to create the required tables and triggers.
                  </div>
                </div>
              </div>
            </div>
          )}

          </section>
        </div>

        <footer className="flex shrink-0 flex-col gap-3 border-t border-white/10 bg-surface-container px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="min-w-0">
            <p className="text-xs font-medium text-on-surface">Signed in</p>
            <p className="truncate text-xs text-on-surface-variant">{accountEmail}</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="flex cursor-pointer items-center justify-center gap-2 self-start rounded-lg border border-error/30 px-3 py-2 text-sm font-medium text-error transition-colors hover:bg-error/10 sm:self-auto"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
              logout
            </span>
            Sign out
          </button>
        </footer>
      </div>
    </div>
  );
}
