"use client";
import * as React from "react";
import { cn } from "@/lib/utils";

export type TabItem = { id: string; label: string; content: React.ReactNode };

/**
 * 頁內分頁：所有分頁內容由 server 一次渲染好，切換只是顯示/隱藏，不重新載入。
 * 目前分頁同步到網址 ?tab=，重整或分享連結都能回到同一頁。
 */
export function Tabs({ tabs, initial }: { tabs: TabItem[]; initial?: string }) {
  const [active, setActive] = React.useState(
    tabs.some((t) => t.id === initial) ? (initial as string) : tabs[0].id,
  );

  function select(id: string) {
    setActive(id);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", id);
    window.history.replaceState(null, "", url.toString());
  }

  return (
    <div>
      <div
        role="tablist"
        className="glass-subtle mb-5 flex items-center gap-0.5 overflow-x-auto rounded-2xl p-0.5 text-sm"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={active === t.id}
            onClick={() => select(t.id)}
            className={cn(
              "flex-1 whitespace-nowrap rounded-xl px-4 py-2 transition-colors",
              active === t.id
                ? "bg-white/85 font-semibold text-slate-900 shadow-sm dark:bg-slate-900/60 dark:text-slate-100"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.id} role="tabpanel" hidden={active !== t.id}>
          {t.content}
        </div>
      ))}
    </div>
  );
}
