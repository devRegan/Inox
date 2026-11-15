"use client";

import { type FormEvent, useEffect, useState } from "react";
import Image from "next/image";
import { ArrowRight, LoaderCircle, LockKeyhole, Mail, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase";

type AuthMode = "login" | "signup";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    const supabase = getSupabaseBrowserClient();
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (active && session) router.replace("/");
      }
    );

    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        console.error("Could not check the current sign-in session:", error);
        return;
      }
      if (active && data.session) router.replace("/");
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [router]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage("");
    setNotice("");
    setIsSubmitting(true);

    try {
      const supabase = getSupabaseBrowserClient();
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: fullName.trim() },
            emailRedirectTo: window.location.origin,
          },
        });
        if (error) throw error;

        if (!data.session) {
          setNotice("Check your email for a confirmation link to finish creating your account.");
        } else {
          router.replace("/");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        router.replace("/");
      }
    } catch (error) {
      console.error("Could not authenticate with email and password:", error);
      setErrorMessage(
        error instanceof Error ? error.message : "Authentication failed. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const configured = isSupabaseConfigured;

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-y-auto bg-[#0d0d12] px-4 py-10 text-[#e5e1e4]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(128,131,255,0.18),transparent_40%),radial-gradient(ellipse_at_bottom_right,rgba(78,222,163,0.12),transparent_30%)]" />
      <section className="auth-shell relative w-full max-w-md rounded-2xl p-7 shadow-2xl shadow-black/30 sm:p-9">
        <div className="mb-8 flex flex-col items-center text-center">
          <Image
            src="/icons/Ionx.png"
            alt="Ionx"
            width={48}
            height={48}
            className="mb-4 rounded-xl"
          />
          <h1 className="text-2xl font-semibold tracking-tight">Welcome to Ionx</h1>
          <p className="mt-2 text-sm text-[#aaa8b4]">
            Sign in to your AI workspace
          </p>
        </div>

        {!configured ? (
          <div className="rounded-xl border border-amber-300/20 bg-amber-300/5 p-4 text-sm leading-6 text-amber-100">
            Authentication needs Supabase configuration. Add{" "}
            <code className="rounded bg-black/30 px-1.5 py-0.5">
              NEXT_PUBLIC_SUPABASE_URL
            </code>{" "}
            and{" "}
            <code className="rounded bg-black/30 px-1.5 py-0.5">
              NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
            </code>{" "}
            to <code>frontend/.env.local</code>, then restart the frontend.
            Setup instructions are in the project README.
          </div>
        ) : (
          <>
            <div className="mb-6 grid grid-cols-2 rounded-lg bg-black/25 p-1" role="tablist">
              {(["login", "signup"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  role="tab"
                  aria-selected={mode === option}
                  onClick={() => {
                    setMode(option);
                    setErrorMessage("");
                    setNotice("");
                  }}
                  className={`rounded-md px-3 py-2 text-sm font-medium capitalize transition-colors ${
                    mode === option
                      ? "bg-[#353437] text-white shadow-sm"
                      : "text-[#aaa8b4] hover:text-white"
                  }`}
                >
                  {option === "login" ? "Sign in" : "Create account"}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "signup" && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#c7c4d7]">Full name</span>
                  <span className="relative block">
                    <UserRound aria-hidden="true" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#777580]" />
                    <input
                      type="text"
                      autoComplete="name"
                      required
                      maxLength={100}
                      value={fullName}
                      onChange={(event) => setFullName(event.target.value)}
                      placeholder="Your name"
                      className="w-full rounded-xl border border-white/10 bg-[#101012]/90 py-3 pl-10 pr-3 text-sm outline-none transition-all placeholder:text-[#777580] focus:border-[#8083ff]"
                    />
                  </span>
                </label>
              )}
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#c7c4d7]">Email</span>
                <span className="relative block">
                  <Mail aria-hidden="true" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#777580]" />
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-white/10 bg-[#101012]/90 py-3 pl-10 pr-3 text-sm outline-none transition-all placeholder:text-[#777580] focus:border-[#8083ff]"
                  />
                </span>
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#c7c4d7]">Password</span>
                <span className="relative block">
                  <LockKeyhole aria-hidden="true" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#777580]" />
                  <input
                    type="password"
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    required
                    minLength={6}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full rounded-xl border border-white/10 bg-[#101012]/90 py-3 pl-10 pr-3 text-sm outline-none transition-all placeholder:text-[#777580] focus:border-[#8083ff]"
                  />
                </span>
              </label>

              {errorMessage && (
                <p role="alert" className="rounded-lg border border-red-400/20 bg-red-400/5 px-3 py-2.5 text-sm text-red-200">
                  {errorMessage}
                </p>
              )}
              {notice && (
                <p role="status" className="rounded-lg border border-emerald-300/20 bg-emerald-300/5 px-3 py-2.5 text-sm text-emerald-200">
                  {notice}
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#8083ff] px-4 py-3 text-sm font-semibold text-[#10104b] transition-colors hover:bg-[#a1a3ff] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? (
                  <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    {mode === "login" ? "Sign in" : "Create account"}
                    <ArrowRight aria-hidden="true" className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            <p className="mt-6 text-center text-xs leading-5 text-[#777580]">
              You can upload or change your profile photo anytime from Profile settings.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
