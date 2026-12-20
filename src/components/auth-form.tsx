"use client";

import Link from "next/link";
import { AlertCircle, LogIn, UserRoundPlus } from "lucide-react";
import { signIn } from "next-auth/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { api, ClientApiError } from "@/lib/api";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "./ui/card";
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
  const Icon = mode === "login" ? LogIn : UserRoundPlus;
  return (
    <div className="mx-auto grid w-full max-w-md py-4 sm:py-10">
      <Card className="overflow-hidden">
        <CardHeader className="justify-items-center border-b border-ds-line bg-ds-paper text-center">
          <span className="mb-2 grid size-12 place-items-center rounded-ds-control bg-brand-soft text-brand-dark">
            <Icon className="size-6" aria-hidden />
          </span>
          <h1 className="text-ds-display font-extrabold tracking-tight">{t(mode)}</h1>
          <CardDescription>{t(mode === "login" ? "loginDescription" : "signupDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="pt-5 sm:pt-6">
          <form onSubmit={onSubmit} method="post" className="flex flex-col gap-4">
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
            {mode === "signup" && <p id="auth-password-hint" className="-mt-2 text-ds-caption text-ds-muted">{t("passwordHint")}</p>}
            {error && (
              <p role="alert" className="flex items-start gap-2 rounded-ds-control bg-ds-destructive-soft p-3 text-sm font-semibold text-ds-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                {error}
              </p>
            )}
            <Button type="submit" size="lg" loading={busy}>{t(mode)}</Button>
          </form>
        </CardContent>
        <CardFooter className="justify-center gap-x-1 gap-y-0 border-t border-ds-line bg-ds-paper px-3 py-1 text-center text-sm text-ds-muted sm:py-2">
          <span>{t(mode === "login" ? "noAccount" : "haveAccount")}</span>
          <Button asChild variant="link" size="sm" className="px-1">
            <Link href={`/${other}${next ? `?next=${encodeURIComponent(next)}` : ""}`}>{t(other)}</Link>
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
