"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { chinishAssets, type ChinishAvatar } from "@/components/chinish-icons";
import type { HomeCommunityPost, HomeCommunityResult } from "@/server/dictionary-home";
import styles from "@/app/dictionary-home.module.css";
import { ChinishIcon } from "../chinish-icons";

// Centre column "Hỏi đáp cộng đồng": one fixed horizontal frame with
// overflow-x: auto and equal cards. Posts are the latest APPROVED root
// comments from the server — no pin, no invented content. Liking is real
// (PATCH /api/words/{wordId}/contributions); signed-out users go to login.
// Báo xấu / Chặn have no backend in V1, so they answer honestly that the
// feature is unavailable instead of faking success.
const MENU_WIDTH = 120;
// The menu holds exactly two items and measures ~80px tall (measured
// 120x80 at 1920px). Used only until the menu is mounted and its real
// height can be read.
const MENU_HEIGHT_FALLBACK = 80;
// The 12 offline Devin avatars (ChinishAvatar); the hash picks one
// deterministically per author id — no real identity is bound to a mockup name.
const AVATARS: ChinishAvatar[] = ["ink", "bamboo", "lantern", "moon", "peach", "cloud", "scholar", "lotus", "tea", "plum", "ocean", "spark"];

function avatarFor(authorId: string): string {
  let hash = 0;
  for (let i = 0; i < authorId.length; i++) hash = (hash * 31 + authorId.charCodeAt(i)) >>> 0;
  return chinishAssets.avatar(AVATARS[hash % AVATARS.length]!);
}

function relativeTime(iso: string, locale: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const rtf = new Intl.RelativeTimeFormat(locale === "zh" ? "zh-CN" : locale, { numeric: "auto" });
  const minutes = Math.round(diffMs / 60_000);
  if (minutes < 60) return rtf.format(-minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return rtf.format(-hours, "hour");
  return rtf.format(-Math.round(hours / 24), "day");
}

export function HomeCommunity({ initial, signedIn }: { initial: HomeCommunityResult; signedIn: boolean }) {
  const t = useTranslations("dictionaryHome");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const [posts, setPosts] = useState<HomeCommunityPost[]>(initial.state === "ok" ? initial.posts : []);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const [pendingLike, setPendingLike] = useState<string | null>(null);
  const [likeFailed, setLikeFailed] = useState(false);
  const [notice, setNotice] = useState<{ postId: string; text: string } | null>(null);
  const menuButtonRefs = useRef(new Map<string, HTMLButtonElement>());
  const openMenuIdRef = useRef<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const openMenu = (id: string) => {
    openMenuIdRef.current = id;
    setOpenMenuId(id);
  };

  const closeMenu = useCallback((restoreFocus = true) => {
    const prev = openMenuIdRef.current;
    openMenuIdRef.current = null;
    setOpenMenuId(null);
    setMenuPos(null);
    if (restoreFocus && prev) menuButtonRefs.current.get(prev)?.focus();
  }, []);

  useEffect(() => {
    if (!openMenuId) return;
    const reposition = () => {
      const button = menuButtonRefs.current.get(openMenuId);
      if (!button) return;
      const rect = button.getBoundingClientRect();
      // Never render the menu below the viewport: when the button sits
      // near the bottom edge the menu would open off-screen, and a
      // position:fixed menu cannot be scrolled into view. Flip it above
      // the button when there is no room below.
      const height = menuRef.current?.offsetHeight ?? MENU_HEIGHT_FALLBACK;
      let top = rect.bottom + 4;
      if (top + height > window.innerHeight - 8) {
        top = Math.max(8, rect.top - 4 - height);
      }
      setMenuPos({ top, left: Math.max(8, rect.right - MENU_WIDTH) });
    };
    reposition();
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeMenu();
    };
    const onPointer = (e: PointerEvent) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      if (menuButtonRefs.current.get(openMenuId)?.contains(e.target as Node)) return;
      closeMenu(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [openMenuId, closeMenu]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const like = async (post: HomeCommunityPost) => {
    if (pendingLike) return;
    if (!signedIn) {
      router.push("/login?next=/");
      return;
    }
    const liked = post.viewerReaction === "LIKE";
    const next = liked ? null : "LIKE";
    setPendingLike(post.id);
    setLikeFailed(false);
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? { ...p, viewerReaction: next, likeCount: p.likeCount + (next === "LIKE" ? 1 : -1) }
          : p,
      ),
    );
    try {
      const result = await api<{ likeCount: number; viewerReaction: "LIKE" | "DISLIKE" | null }>(
        `/api/words/${post.wordId}/contributions`,
        { method: "PATCH", body: { contributionId: post.id, reaction: next } },
      );
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, likeCount: result.likeCount, viewerReaction: result.viewerReaction } : p)),
      );
    } catch {
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, viewerReaction: post.viewerReaction, likeCount: post.likeCount } : p)),
      );
      setLikeFailed(true);
    } finally {
      setPendingLike(null);
    }
  };

  const unavailable = (postId: string, key: "communityReportUnavailable" | "communityBlockUnavailable") => {
    setNotice({ postId, text: t(key) });
    closeMenu();
  };

  if (initial.state === "unavailable") {
    return (
      <section className={`${styles.community} card p-4`} aria-labelledby="home-community-title" data-testid="home-community">
        <h2 id="home-community-title" className={styles.cardTitle}>{t("communityTitle")}</h2>
        <p className={styles.sectionNote}>{t("communityUnavailable")}</p>
      </section>
    );
  }

  return (
    <section className={`${styles.community} card p-4`} aria-labelledby="home-community-title" data-testid="home-community">
      <h2 id="home-community-title" className={styles.cardTitle}>{t("communityTitle")}</h2>
      {posts.length === 0 ? (
        <p className={styles.sectionNote}>{t("communityEmpty")}</p>
      ) : (
        <div className={styles.scrollRow} data-testid="home-community-scroll">
          {posts.map((post) => (
            <article key={post.id} className={styles.postCard} data-testid={`home-community-post-${post.id}`}>
              <div className={styles.postHead}>
                <img
                  src={post.author.image ?? avatarFor(post.author.id)}
                  alt=""
                  width={32}
                  height={32}
                  className={styles.postAvatar}
                  loading="lazy"
                />
                <span className={styles.postAuthor}>{post.author.name}</span>
                <time className={styles.postTime} dateTime={post.createdAt}>
                  {relativeTime(post.createdAt, locale)}
                </time>
                <button
                  type="button"
                  ref={(el) => {
                    if (el) menuButtonRefs.current.set(post.id, el);
                    else menuButtonRefs.current.delete(post.id);
                  }}
                  className={styles.postMenuButton}
                  aria-label={`${t("communityMenu")} · ${post.author.name}`}
                  aria-expanded={openMenuId === post.id}
                  onClick={() => (openMenuId === post.id ? closeMenu() : openMenu(post.id))}
                >
                  <ChinishIcon name="dots-vertical" size={20} aria-hidden />
                </button>
              </div>
              <p className={styles.postBody}>{post.body}</p>
              <div className={styles.postActions}>
                <button
                  type="button"
                  className={`${styles.postAction} ${post.viewerReaction === "LIKE" ? styles.postActionLiked : ""}`}
                  aria-pressed={post.viewerReaction === "LIKE"}
                  disabled={pendingLike === post.id}
                  onClick={() => like(post)}
                >
                  <span key={`${post.id}-${post.likeCount}-${post.viewerReaction}`} className={styles.heartBounce}>
                    <ChinishIcon name="heart" size={18} aria-hidden />
                  </span>
                  {t("communityLike")} {post.likeCount}
                </button>
                <Link href={`/dictionary/${post.wordId}#contributions`} className={styles.postAction}>
                  <ChinishIcon name="message-circle" size={18} aria-hidden />
                  {t("communityComment")} {post.replyCount}
                </Link>
              </div>
              {notice?.postId === post.id ? (
                <p className={styles.postNotice} role="status">{notice.text}</p>
              ) : null}
            </article>
          ))}
        </div>
      )}
      {likeFailed ? (
        <p className={styles.sectionNote} role="alert">{tc("error")}</p>
      ) : null}
      {openMenuId && menuPos ? (
        <div ref={menuRef} className={styles.menuOverlay} style={{ top: menuPos.top, left: menuPos.left }} role="menu">
          <button type="button" role="menuitem" className={`${styles.menuItem} ${styles.menuItemReport}`} onClick={() => unavailable(openMenuId, "communityReportUnavailable")}>
            {t("communityReport")}
          </button>
          <button type="button" role="menuitem" className={`${styles.menuItem} ${styles.menuItemBlock}`} onClick={() => unavailable(openMenuId, "communityBlockUnavailable")}>
            {t("communityBlock")}
          </button>
        </div>
      ) : null}
    </section>
  );
}
