"use client";

import Link from "next/link";
import { signIn } from "next-auth/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { api, ClientApiError } from "@/lib/api";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Input } from "./ui/input";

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
      <h1 className="mb-5 text-ds-display font-extrabold">{t(mode)}</h1>
      <Card>
        <form onSubmit={onSubmit} method="post" className="flex flex-col gap-4 p-5 sm:p-6">
          <label className="text-sm font-semibold">
            {t("email")}
            <Input className="mt-1" name="email" type="email" required autoComplete="email" />
          </label>
          {mode === "signup" && (
            <label className="text-sm font-semibold">
              {t("name")}
              <Input className="mt-1" name="name" type="text" maxLength={80} autoComplete="nickname" />
            </label>
          )}
          <label className="text-sm font-semibold">
            {t("password")}
            <Input className="mt-1" name="password" type="password" required minLength={8} maxLength={100} autoComplete={mode === "login" ? "current-password" : "new-password"} aria-describedby={mode === "signup" ? "auth-password-hint" : undefined} />
          </label>
          {mode === "signup" && <span id="auth-password-hint" className="mt-1 block text-ds-caption font-normal text-ds-muted">{t("passwordHint")}</span>}
          {error && <p role="alert" className="text-sm font-semibold text-ds-destructive">{error}</p>}
          <Button type="submit" loading={busy}>{t(mode)}</Button>
        </form>
      </Card>
      <p className="mt-4 text-center text-sm text-ds-muted">
        {t(mode === "login" ? "noAccount" : "haveAccount")}{" "}
        <Button asChild variant="link" size="sm" className="px-1">
          <Link href={`/${other}${next ? `?next=${encodeURIComponent(next)}` : ""}`}>{t(other)}</Link>
        </Button>
      </p>
    </div>
  );
}
