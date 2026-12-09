"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { format } from "date-fns";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AdjustBalancePopover } from "@/app/manage/_components/adjust-balance-popover";
import type { SubordinateRow } from "@/app/manage/_components/types";

export type AdjustmentItem = {
  id: string;
  days: number;
  reason: string;
  createdAt: string;
  createdByName: string;
};

/** 本週期的餘額調整紀錄 + 新增 / 刪除（HR） */
export function AdjustmentList({
  items,
  canEdit,
  adjustRow,
}: {
  items: AdjustmentItem[];
  canEdit: boolean;
  /** 給「調整餘額」視窗用的基本資料；null = 目前沒有週期，不能調整 */
  adjustRow: SubordinateRow | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  async function remove(a: AdjustmentItem) {
    if (!confirm(`刪除這筆調整？\n${a.days > 0 ? "+" : ""}${a.days} 天（${a.reason}）\n刪除後餘額會立刻重新計算。`)) return;
    setBusy(a.id);
    try {
      const res = await fetch(`/api/admin/balance-adjustments/${a.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "刪除失敗");
        return;
      }
      toast.success("已刪除調整");
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="glass-strong rounded-3xl p-6">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-sm font-semibold text-slate-900">本週期餘額調整</div>
        {canEdit && (
          <Button size="xs" variant="primary" disabled={!adjustRow} onClick={() => setOpen(true)}>
            新增調整
          </Button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-slate-500">本週期沒有調整紀錄。</p>
      ) : (
        <ul className="divide-y divide-white/40 dark:divide-slate-700/40">
          {items.map((a) => (
            <li key={a.id} className="flex items-start gap-3 py-2.5 text-sm">
              <span
                className={`mt-0.5 w-14 flex-shrink-0 text-right font-semibold tabular-nums ${
                  a.days > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                }`}
              >
                {a.days > 0 ? "+" : ""}
                {a.days}
              </span>
              <div className="min-w-0 flex-1">
                <div className="break-words text-slate-800 dark:text-slate-200">{a.reason}</div>
                <div className="text-[11px] text-slate-400">
                  {format(new Date(a.createdAt), "yyyy-MM-dd HH:mm")} · {a.createdByName}
                </div>
              </div>
              {canEdit && (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  disabled={busy === a.id}
                  onClick={() => remove(a)}
                  icon={<Trash2 className="h-3.5 w-3.5 text-rose-500" />}
                  aria-label="刪除這筆調整"
                />
              )}
            </li>
          ))}
        </ul>
      )}

      {open && adjustRow && (
        <AdjustBalancePopover row={adjustRow} onClose={() => setOpen(false)} onAdjusted={() => router.refresh()} />
      )}
    </div>
  );
}
