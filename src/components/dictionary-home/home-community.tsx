"use client";

import Link from "next/link";
import { wordHref } from "@/lib/word-url";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { api } from "@/lib/api";
import { chinishAssets, type ChinishAvatar } from "@/components/chinish-icons";
import type { HomeCommunityPost, HomeCommunityResult } from "@/server/dictionary-home";
import styles from "@/app/dictionary-home.module.css";
import { ChinishIcon } from "../chinish-icons";

// Centre column "Hỏi đáp cộng đồng": one fixed horizontal frame with
// overflow-x: auto and equal cards. Posts are the latest APPROVED root
// comments from the server — no pin, no invented content. Liking is real
// (PATCH /api/words/{wordId}/contributions); signed-out users go to login.
// No approved posts, no section (no empty-state note).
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
  const [pendingLike, setPendingLike] = useState<string | null>(null);
  const [likeFailed, setLikeFailed] = useState(false);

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


  if (initial.state === "unavailable") {
    return (
      <section className={`${styles.community} card p-4`} aria-labelledby="home-community-title" data-testid="home-community">
        <h2 id="home-community-title" className={styles.cardTitle}>{t("communityTitle")}</h2>
        <p className={styles.sectionNote}>{t("communityUnavailable")}</p>
      </section>
    );
  }

  if (posts.length === 0) return null;

  return (
    <section className={`${styles.community} card p-4`} aria-labelledby="home-community-title" data-testid="home-community">
      <h2 id="home-community-title" className={styles.cardTitle}>{t("communityTitle")}</h2>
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
                <Link href={`${wordHref(post.wordSimplified, post.wordPinyinNumbered, post.wordTraditional)}#contributions`} className={styles.postAction}>
                  <ChinishIcon name="message-circle" size={18} aria-hidden />
                  {t("communityComment")} {post.replyCount}
                </Link>
              </div>
            </article>
          ))}
        </div>
      {likeFailed ? (
        <p className={styles.sectionNote} role="alert">{tc("error")}</p>
      ) : null}
    </section>
  );
}
