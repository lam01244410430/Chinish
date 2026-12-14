"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Avatar } from "radix-ui";
import { ChevronRight, Languages, LayoutDashboard, LogOut, Settings, ShieldCheck, UserRound } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { LocaleOptions } from "./locale-switch";
import styles from "./account-menu.module.css";

type AvatarTier = "normal" | "vip" | "admin";

export function AccountAvatar({ name, image, tier, ribbon }: {
  name: string;
  image: string | null;
  tier?: AvatarTier;
  ribbon?: string;
}) {
  const initials = (name.split("@")[0] ?? "").trim().split(/\s+/u).slice(0, 2)
    .map((part) => Array.from(part)[0]).join("").toLocaleUpperCase();
  return (
    <span className={styles.avatarFrame} data-tier={tier} aria-hidden="true">
      <Avatar.Root className={styles.avatar}>
        {image && <Avatar.Image className={styles.image} src={image} alt="" referrerPolicy="no-referrer" />}
        <Avatar.Fallback>{initials || <UserRound size={18} />}</Avatar.Fallback>
      </Avatar.Root>
      {tier === "admin" && ribbon && <span className={styles.ribbon}>{ribbon}</span>}
    </span>
  );
}

export function AccountMenu({ name, image, isAdmin, canOpenAdmin, signOutAction }: {
  name: string;
  image: string | null;
  isAdmin: boolean;
  canOpenAdmin: boolean;
  signOutAction: () => Promise<void>;
}) {
  const t = useTranslations("accountMenu");
  const profile = useTranslations("profile");
  const [open, setOpen] = useState(false);
  const hoverOnly = useRef(false);
  const focusBeforeHover = useRef<HTMLElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const signOutForm = useRef<HTMLFormElement>(null);
  const links = [
    { href: "/dashboard", label: t("dashboard"), icon: LayoutDashboard },
    ...(canOpenAdmin ? [{ href: "/admin", label: t("admin"), icon: ShieldCheck }] : []),
    { href: "/profile", label: t("profile"), icon: UserRound },
    { href: "/profile#preferences", label: t("settings"), icon: Settings },
  ];

  useEffect(() => () => clearTimeout(timer.current), []);

  function useExplicitInteraction() {
    clearTimeout(timer.current);
    hoverOnly.current = false;
  }

  function enterTrigger(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType !== "mouse") return;
    clearTimeout(timer.current);
    if (!open) {
      timer.current = setTimeout(() => {
        focusBeforeHover.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        hoverOnly.current = true;
        setOpen(true);
      }, 150);
    }
  }

  function leaveHover(event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
    clearTimeout(timer.current);
    if (hoverOnly.current) timer.current = setTimeout(() => setOpen(false), 240);
  }

  return (
    <DropdownMenu.Root modal={false} open={open} onOpenChange={(next) => {
      clearTimeout(timer.current);
      if (next) hoverOnly.current = false;
      setOpen(next);
    }}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={isAdmin ? t("openAdmin", { name }) : t("open", { name })}
          className={styles.trigger}
          onPointerEnter={enterTrigger}
          onPointerLeave={leaveHover}
          onPointerDown={useExplicitInteraction}
          onKeyDown={useExplicitInteraction}
        >
          <AccountAvatar name={name} image={image} tier={isAdmin ? "admin" : undefined} ribbon={t("adminBadge")} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className={styles.menu}
          align="end"
          sideOffset={8}
          collisionPadding={8}
          onPointerEnter={() => clearTimeout(timer.current)}
          onPointerLeave={leaveHover}
          onKeyDown={useExplicitInteraction}
          onCloseAutoFocus={(event) => {
            if (!hoverOnly.current) return;
            event.preventDefault();
            if (document.activeElement === document.body) focusBeforeHover.current?.focus({ preventScroll: true });
          }}
        >
          <DropdownMenu.Label className={styles.label}>{name}</DropdownMenu.Label>
          <DropdownMenu.Separator className={styles.separator} />
          {links.map(({ href, label, icon: Icon }) => (
            <DropdownMenu.Item key={href} className={styles.item} asChild>
              <Link href={href}><Icon size={17} aria-hidden />{label}</Link>
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger className={styles.item}>
              <Languages size={17} aria-hidden />{profile("language")}
              <ChevronRight size={15} aria-hidden className={styles.chevron} />
            </DropdownMenu.SubTrigger>
            <DropdownMenu.Portal>
              <DropdownMenu.SubContent
                className={styles.menu}
                sideOffset={4}
                collisionPadding={8}
                onPointerEnter={() => clearTimeout(timer.current)}
                onPointerLeave={leaveHover}
              >
                <LocaleOptions itemClass={styles.item} />
              </DropdownMenu.SubContent>
            </DropdownMenu.Portal>
          </DropdownMenu.Sub>
          <DropdownMenu.Separator className={styles.separator} />
          <DropdownMenu.Item className={styles.item} onSelect={() => signOutForm.current?.requestSubmit()}>
            <LogOut size={17} aria-hidden />{profile("signOut")}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
      <form ref={signOutForm} action={signOutAction} />
    </DropdownMenu.Root>
  );
}
