"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Avatar } from "radix-ui";
import { FileText, LayoutDashboard, LogOut, Settings, ShieldCheck, UserRound, Users } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ComponentProps, type ComponentType, type PointerEvent } from "react";
import { clearGroupSessionData } from "./group-shared";
import styles from "./account-menu.module.css";

type AvatarTier = "normal" | "vip" | "admin";

// DropdownMenu.Content forwards this Menu callback, but its public type omits it.
const AccountMenuContent: ComponentType<ComponentProps<typeof DropdownMenu.Content> & {
  onOpenAutoFocus: (event: Event) => void;
}> = DropdownMenu.Content;

export function AccountAvatar({ name, image, tier, badge }: {
  name: string;
  image: string | null;
  tier?: AvatarTier;
  badge?: string;
}) {
  const initials = (name.split("@")[0] ?? "").trim().split(/\s+/u).slice(0, 2)
    .map((part) => Array.from(part)[0]).join("").toLocaleUpperCase();
  return (
    <span className={styles.avatarFrame} data-tier={tier} aria-hidden="true">
      <Avatar.Root className={styles.avatar}>
        {image && <Avatar.Image className={styles.image} src={image} alt="" referrerPolicy="no-referrer" />}
        <Avatar.Fallback>{initials || <UserRound size={18} />}</Avatar.Fallback>
      </Avatar.Root>
      {tier === "admin" && badge && <span className={styles.badge}>{badge}</span>}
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
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const signOutForm = useRef<HTMLFormElement>(null);
  const links = [
    { href: "/dashboard", label: t("dashboard"), icon: LayoutDashboard },
    { href: "/groups", label: t("groups"), icon: Users },
    { href: "/materials", label: t("materials"), icon: FileText },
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

  function keepHoverFocus(event: Event | PointerEvent) {
    if (hoverOnly.current) event.preventDefault();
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
          <AccountAvatar name={name} image={image} tier={isAdmin ? "admin" : undefined} badge={t("adminBadge")} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <AccountMenuContent
          className={styles.menu}
          align="end"
          sideOffset={8}
          collisionPadding={8}
          onPointerEnter={() => clearTimeout(timer.current)}
          onPointerLeave={leaveHover}
          onKeyDown={useExplicitInteraction}
          onOpenAutoFocus={keepHoverFocus}
          onCloseAutoFocus={keepHoverFocus}
        >
          <DropdownMenu.Label className={styles.label}>{name}</DropdownMenu.Label>
          <DropdownMenu.Separator className={styles.separator} />
          {links.map(({ href, label, icon: Icon }) => (
            <DropdownMenu.Item key={href} className={styles.item} onPointerMove={keepHoverFocus} onPointerLeave={keepHoverFocus} asChild>
              <Link href={href}><Icon size={17} aria-hidden />{label}</Link>
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Separator className={styles.separator} />
          <DropdownMenu.Item className={styles.item} onPointerMove={keepHoverFocus} onPointerLeave={keepHoverFocus} onSelect={() => signOutForm.current?.requestSubmit()}>
            <LogOut size={17} aria-hidden />{profile("signOut")}
          </DropdownMenu.Item>
        </AccountMenuContent>
      </DropdownMenu.Portal>
      <form ref={signOutForm} action={signOutAction} onSubmit={() => clearGroupSessionData()} />
    </DropdownMenu.Root>
  );
}
