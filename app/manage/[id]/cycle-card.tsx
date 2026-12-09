"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { CalendarClock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { calendarCycle } from "@/lib/cycle";

/**
 * 特休週期設定（HR）。
 * 這裡只決定「週期從每年幾月幾日開始」；法定天數永遠依實際正職年資，不受這裡影響。
 */
export function CycleCard({
  userId,
  annualLeaveEnabled,
  override,
  autoCycle,
  seniority,
}: {
  userId: string;
  annualLeaveEnabled: boolean;
  /** 已設定的月日（"MM-DD"），沒有則 null = 依到職週年日 */
  override: string | null;
  /** 未設定時的週期（ISO）；未滿 6 個月則 null */
  autoCycle: { start: string; end: string } | null;
  /** 依年資算出的目前法定天數與年資說明；未滿 6 個月則 null */
  seniority: { entitlement: number; label: string } | null;
}) {
  const router = useRouter();
  const [month, setMonth] = useState(override ? Number(override.slice(0, 2)) : 1);
  const [day, setDay] = useState(override ? Number(override.slice(3, 5)) : 1);
  const [mode, setMode] = useState<"auto" | "fixed">(override ? "fixed" : "auto");
  const [pending, setPending] = useState(false);

  const maxDay = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  const safeDay = Math.min(day, maxDay);
  const value = `${String(month).padStart(2, "0")}-${String(safeDay).padStart(2, "0")}`;
  const dirty = mode === "auto" ? override !== null : override !== value;

  const preview = useMemo(() => {
    if (mode === "auto") return autoCycle ? { start: new Date(autoCycle.start), end: new Date(autoCycle.end) } : null;
    return calendarCycle(new Date(Date.UTC(2000, month - 1, safeDay)), new Date());
  }, [mode, autoCycle, month, safeDay]);

  async function save() {
    setPending(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cycleAnchorDate: mode === "auto" ? null : `2000-${value}` }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "更新失敗");
        return;
      }
      toast.success(mode === "auto" ? "已改回依到職週年日" : `週期已改為每年 ${month}/${safeDay} 起算`);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="glass-strong rounded-3xl p-6">
      <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-900">
        <CalendarClock className="h-4 w-4 text-ios-indigo" />
        特休週期
        {override && (
          <span className="rounded-full bg-ios-indigo/15 px-2 py-0.5 text-[10px] font-semibold text-ios-indigo">
            每年 {Number(override.slice(0, 2))}/{Number(override.slice(3, 5))} 起算
          </span>
        )}
      </div>
      <p className="mb-4 text-xs text-slate-500">
        決定特休「每年從哪天開始算」。<strong className="text-slate-700">法定天數不受影響</strong>
        ，一律依實際正職年資計算
        {seniority ? `（目前${seniority.label}，法定 ${seniority.entitlement} 天）` : "（目前未滿 6 個月，尚無特休）"}。
      </p>

      {!annualLeaveEnabled && (
        <p className="mb-3 rounded-xl bg-amber-50/70 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          此員工目前未開啟「享有特休」，需先開啟才會產生週期。
        </p>
      )}

      <div className="mb-3 flex flex-wrap gap-2">
        <Button
          type="button"
          size="xs"
          variant={mode === "auto" ? "primary" : "ghost"}
          onClick={() => setMode("auto")}
        >
          依到職週年日（預設）
        </Button>
        <Button
          type="button"
          size="xs"
          variant={mode === "fixed" ? "primary" : "ghost"}
          onClick={() => setMode("fixed")}
        >
          每年固定日期起算
        </Button>
      </div>

      {mode === "fixed" && (
        <div className="mb-3 flex items-center gap-2">
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="input w-24">
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1} 月
              </option>
            ))}
          </select>
          <select value={safeDay} onChange={(e) => setDay(Number(e.target.value))} className="input w-24">
            {Array.from({ length: maxDay }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1} 日
              </option>
            ))}
          </select>
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={() => {
              setMonth(1);
              setDay(1);
            }}
          >
            設為 1/1
          </Button>
        </div>
      )}

      <div className="rounded-2xl bg-slate-100/60 px-4 py-3 text-xs text-slate-600 dark:bg-slate-800/40 dark:text-slate-300">
        {preview ? (
          <>
            套用後本週期：
            <strong className="mx-1 text-slate-900 dark:text-slate-100">
              {format(preview.start, "yyyy-MM-dd")} ~ {format(preview.end, "yyyy-MM-dd")}
            </strong>
            {seniority && <>，法定 {seniority.entitlement} 天</>}
          </>
        ) : (
          <>目前沒有特休週期（年資未滿 6 個月）。</>
        )}
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
        ⚠ 餘額調整與折發結算綁在「週期起始日」上；改週期後，舊週期的調整與結算不會自動搬到新週期。已核准的請假依日期落在哪個週期計算。
      </p>

      <div className="mt-4 flex justify-end">
        <SubmitButton type="button" pending={pending} loadingText="儲存中…" disabled={!dirty} onClick={save}>
          儲存週期設定
        </SubmitButton>
      </div>
    </div>
  );
}
