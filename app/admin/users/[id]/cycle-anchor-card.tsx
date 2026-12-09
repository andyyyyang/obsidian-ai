"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { CalendarClock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { getCurrentAnniversaryYear } from "@/lib/leave";

/**
 * HR 手動指定特休週期起算日（例如混合制員工想改成每年 01/01 起算）。
 * 預覽直接用跟後端同一套 getCurrentAnniversaryYear 算，所見即所得。
 */
export function CycleAnchorCard({
  userId,
  autoAnchor,
  override,
  annualLeaveEnabled,
}: {
  userId: string;
  /** 未覆寫時系統推算的起算日（yyyy-MM-dd） */
  autoAnchor: string;
  /** 目前已覆寫的起算日，沒有則 null */
  override: string | null;
  annualLeaveEnabled: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState(override ?? "");
  const [pending, setPending] = useState(false);

  const autoYear = autoAnchor.slice(0, 4);
  const jan1Before = `${autoYear}-01-01`;

  const preview = useMemo(() => {
    const d = value || autoAnchor;
    if (!d) return null;
    return getCurrentAnniversaryYear(new Date(`${d}T00:00:00`), new Date());
  }, [value, autoAnchor]);

  const today = format(new Date(), "yyyy-MM-dd");
  const dirty = (value || null) !== override;

  async function save(next: string | null) {
    setPending(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cycleAnchorDate: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "更新失敗");
        return;
      }
      toast.success(next ? "已更新特休週期起算日" : "已改回自動推算");
      if (!next) setValue("");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="glass-strong mb-6 rounded-3xl p-6 animate-fade-in">
      <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-900">
        <CalendarClock className="h-4 w-4 text-ios-indigo" />
        特休週期起算日
        {override && (
          <span className="rounded-full bg-ios-indigo/15 px-2 py-0.5 text-[10px] font-semibold text-ios-indigo">
            已手動指定
          </span>
        )}
      </div>
      <p className="mb-4 text-xs text-slate-500">
        目前系統自動推算為 <strong className="text-slate-700">{autoAnchor}</strong>
        （依到職日與正職年資）。混合制員工可在此手動指定起算日，週期與法定天數會以此日期重新計算。
      </p>

      {!annualLeaveEnabled && (
        <p className="mb-3 rounded-xl bg-amber-50/70 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          此員工目前未開啟「享有特休」，設定後需先開啟才會產生週期。
        </p>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500">
            起算日
          </label>
          <input
            type="date"
            value={value}
            max={today}
            onChange={(e) => setValue(e.target.value)}
            className="input"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="ghost" size="xs" type="button" onClick={() => setValue(jan1Before)}>
            對齊 {jan1Before}（週期改為每年 1/1 起）
          </Button>
        </div>
      </div>

      <div className="mt-4 rounded-2xl bg-slate-100/60 px-4 py-3 text-xs text-slate-600 dark:bg-slate-800/40 dark:text-slate-300">
        {preview ? (
          <>
            套用後本年度：
            <strong className="mx-1 text-slate-900 dark:text-slate-100">
              {format(preview.start, "yyyy-MM-dd")} ~ {format(preview.end, "yyyy-MM-dd")}
            </strong>
            ，法定 <strong className="text-slate-900 dark:text-slate-100">{preview.entitlement}</strong> 天
          </>
        ) : (
          <>以此日期計算目前尚未滿 6 個月，沒有特休週期。</>
        )}
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
        ⚠ 餘額調整、折發結算都綁在「週期起始日」上；更換起算日後，舊週期的調整與結算紀錄不會自動搬到新週期，
        請先確認再儲存。已核准的請假仍依日期落在哪個週期計算。
      </p>

      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {override && (
          <Button variant="ghost" size="sm" type="button" onClick={() => save(null)} disabled={pending}>
            改回自動推算
          </Button>
        )}
        <SubmitButton
          type="button"
          pending={pending}
          loadingText="儲存中…"
          disabled={!dirty || !value}
          onClick={() => save(value)}
        >
          儲存起算日
        </SubmitButton>
      </div>
    </div>
  );
}
