"use client";

// Source: https://unpkg.com/fumadocs-ui@16.20.0/dist/components/toc/block.js
// Fumadocs by Fuma, MIT License, Copyright (c) 2023 Fuma
// Retrieved 2026-12-07.
/*
MIT License

Copyright (c) 2023 Fuma

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/

import { useEffect, useRef } from "react";

export interface TOCBlockItem {
  id: string;
  href: string;
  label: string;
  depth?: number;
}

export interface TOCItemsProps {
  items: readonly TOCBlockItem[];
  activeIds: readonly string[];
  ariaLabel: string;
  className?: string;
  onItemClick?: (index: number) => void;
}

function getItemOffset(depth: number) {
  if (depth <= 2) return 8;
  if (depth === 3) return 20;
  return 32;
}

export function TOCItems({ items, activeIds, ariaLabel, className, onItemClick }: TOCItemsProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const blockRef = useRef<HTMLDivElement>(null);
  const itemsRef = useRef(items);
  const activeIdsRef = useRef(activeIds);
  const itemKey = items.map(({ id, href, label, depth }) => `${id}\0${href}\0${label}\0${depth ?? ""}`).join("\u0001");
  const activeKey = activeIds.join("\u0001");
  itemsRef.current = items;
  activeIdsRef.current = activeIds;

  useEffect(() => {
    const container = containerRef.current;
    const block = blockRef.current;
    if (!container || !block) return;

    const positions = new Map<string, [number, number]>();
    let height = 0;
    const update = () => {
      let top = -1;
      let bottom = -1;
      for (const item of itemsRef.current) {
        if (!activeIdsRef.current.includes(item.id)) continue;
        const position = positions.get(item.href);
        if (!position) continue;
        if (top === -1) top = position[0];
        bottom = position[1];
      }
      block.style.clipPath = top === -1 ? "" : `inset(${top}px 0 ${height - bottom}px round 8px)`;
    };
    const measure = () => {
      positions.clear();
      for (const anchor of container.getElementsByTagName("a")) {
        const href = anchor.getAttribute("href");
        if (href) positions.set(href, [anchor.offsetTop, anchor.offsetTop + anchor.offsetHeight]);
      }
      height = container.clientHeight;
      update();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    measure();
    return () => observer.disconnect();
  }, [itemKey, activeKey]);

  return (
    <nav aria-label={ariaLabel} className={className}>
      <div ref={containerRef} className="relative flex flex-col">
        <div
          ref={blockRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-brand/10 [clip-path:inset(0_0_100%_0_round_8px)] transition-[clip-path] duration-300 ease-out motion-reduce:transition-none"
        />
        {items.map((item, index) => {
          const active = activeIds.includes(item.id);
          return (
            <a
              key={item.id}
              href={item.href}
              data-active={active ? "true" : "false"}
              aria-current={active ? "true" : undefined}
              className="group prose relative py-1 pe-2 text-[0.8125rem]/5 scroll-m-4 text-muted hover:text-ink transition-colors wrap-anywhere data-[active=true]:text-brand-dark"
              style={{ paddingInlineStart: getItemOffset(item.depth ?? 1) }}
              onClick={(event) => {
                if (
                  !onItemClick
                  || event.button !== 0
                  || event.metaKey
                  || event.ctrlKey
                  || event.shiftKey
                  || event.altKey
                ) return;
                event.preventDefault();
                onItemClick(index);
              }}
            >
              {item.label}
            </a>
          );
        })}
      </div>
    </nav>
  );
}
