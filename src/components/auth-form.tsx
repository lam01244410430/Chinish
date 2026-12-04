"use client";

import Link from "next/link";
import { signIn } from "next-auth/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { api, ClientApiError } from "@/lib/api";

/** Only same-site paths are allowed as a post-login target. Browsers read "\\" as "/", so it is refused too. */
const safeNext = (next: string | undefined) => (next && /^\/(?![/\\])[^\\\s]*$/.test(next) ? next : "/learn");

export function AuthForm({ mode, next }: { mode: "login" | "signup"; next?: string }) {
  const t = useTranslations("auth");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const target = safeNext(next);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    setBusy(true);
    setError(null);
    try {
      if (mode === "signup") await api("/api/signup", { body: { email, password, name: String(form.get("name") ?? "") || undefined } });
      const res = await signIn("credentials", { email, password, redirect: false });
      if (res?.error) {
        setError(t("invalid"));
        setBusy(false);
        return;
      }
      window.location.assign(target);
    } catch (err) {
      setError(err instanceof ClientApiError && err.status === 400 ? (mode === "signup" && err.message.includes("registered") ? t("exists") : t("passwordHint")) : t("error"));
      setBusy(false);
    }
  }

  const other = mode === "login" ? "signup" : "login";
  return (
    <div className="mx-auto max-w-sm py-6">
      <h1 className="mb-5 text-2xl font-extrabold">{t(mode)}</h1>
      <form onSubmit={onSubmit} method="post" className="card flex flex-col gap-4 p-5">
        <label className="text-sm font-semibold">
          {t("email")}
          <input className="input mt-1" name="email" type="email" required autoComplete="email" />
        </label>
        {mode === "signup" && (
          <label className="text-sm font-semibold">
            {t("name")}
            <input className="input mt-1" name="name" type="text" maxLength={80} autoComplete="nickname" />
          </label>
        )}
        <label className="text-sm font-semibold">
          {t("password")}
          <input className="input mt-1" name="password" type="password" required minLength={8} maxLength={100} autoComplete={mode === "login" ? "current-password" : "new-password"} />
          {mode === "signup" && <span className="mt-1 block text-xs font-normal text-muted">{t("passwordHint")}</span>}
        </label>
        {error && <p role="alert" className="text-sm font-semibold text-brand">{error}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy}>{t(mode)}</button>
      </form>
      <p className="mt-4 text-center text-sm text-muted">
        {t(mode === "login" ? "noAccount" : "haveAccount")}{" "}
        <Link className="font-semibold text-brand" href={`/${other}${next ? `?next=${encodeURIComponent(next)}` : ""}`}>{t(other)}</Link>
      </p>
    </div>
  );
}
