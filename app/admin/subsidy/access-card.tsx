"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";

type Admin = { id: string; name: string; employeeNo: string; allowed: boolean; isMe: boolean };

/** 誰可以看資歷補助：只有目前有權限的人看得到這張卡；至少保留一位 */
export function AccessCard({ admins }: { admins: Admin[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const holders = admins.filter((a) => a.allowed).length;

  async function toggle(a: Admin) {
    const next = !a.allowed;
    const msg = next
      ? `讓 ${a.name} 也能查看與編輯資歷補助？`
      : a.isMe
        ? "移除你自己的權限？之後你將看不到這一頁。"
        : `移除 ${a.name} 的資歷補助權限？`;
    if (!confirm(msg)) return;
    setBusy(a.id);
    try {
      const res = await fetch("/api/admin/subsidy-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: a.id, allowed: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return toast.error(data.error ?? "操作失敗");
      toast.success(next ? `已授權 ${a.name}` : `已移除 ${a.name}`);
      // 移除自己後這一頁會變成 404，重新整理即可
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="glass-strong rounded-3xl p-5 sm:p-6">
      <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-900">
        <ShieldCheck className="h-4 w-4 text-emerald-600" />
        誰可以看這一頁
      </div>
      <p className="mb-3 text-xs text-slate-500">只有下面打勾的帳號看得到「補助」。其他 HR、主管、員工看不到導覽，也進不來。</p>
      <ul className="divide-y divide-white/40 dark:divide-slate-700/40">
        {admins.map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span className="min-w-0 truncate">
              <span className="font-medium text-slate-900">{a.name}</span>
              <span className="ml-1.5 text-xs text-slate-500">{a.employeeNo}</span>
              {a.isMe && <span className="ml-1.5 rounded-full bg-ios-blue/10 px-1.5 py-0.5 text-[10px] font-semibold text-ios-blue">我</span>}
            </span>
            <button
              type="button"
              disabled={busy === a.id || (a.allowed && holders <= 1)}
              onClick={() => toggle(a)}
              aria-label={`${a.name} 可查看資歷補助`}
              aria-pressed={a.allowed}
              className={`flex-shrink-0 rounded-full px-3 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                a.allowed ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300" : "bg-slate-200/70 text-slate-600 dark:bg-slate-700/50 dark:text-slate-300"
              }`}
            >
              {a.allowed ? "可查看" : "不可查看"}
            </button>
          </li>
        ))}
      </ul>
      {holders <= 1 && <p className="mt-2 text-[11px] text-slate-400">目前只有一位，不能移除（至少要保留一位）。</p>}
    </div>
  );
}
