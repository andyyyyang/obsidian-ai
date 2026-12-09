"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Archive, ArchiveRestore, KeyRound, LogIn, LogOut, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ResetPasswordDialog } from "@/app/manage/_components/reset-password-dialog";

/** 帳號與在離職狀態（HR）：重設密碼、辦理離職 / 恢復、歸檔、刪除 */
export function AccountPanel({
  userId,
  name,
  active,
  archived,
  isSelf,
}: {
  userId: string;
  name: string;
  active: boolean;
  archived: boolean;
  isSelf: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState<string | null>(null);

  async function call(url: string, init: RequestInit, okMsg: string, after?: () => void) {
    setBusy(true);
    try {
      const res = await fetch(url, init);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "操作失敗");
        return null;
      }
      toast.success(okMsg);
      if (after) after();
      else router.refresh();
      return data;
    } finally {
      setBusy(false);
    }
  }

  const post: RequestInit = { method: "POST" };
  const setActive = (active: boolean): RequestInit => ({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ active }),
  });

  async function resetPassword() {
    if (!confirm(`產生 ${name} 的新密碼？\n舊密碼會立刻失效，請把新密碼親自轉達給員工。`)) return;
    const data = await call(`/api/admin/users/${userId}/reset-password`, { method: "POST" }, "已產生新密碼", () => {});
    if (data?.password) setPassword(data.password);
  }

  return (
    <div className="space-y-4">
      <Section title="登入密碼" desc="產生新的臨時密碼，只會顯示一次。">
        <Button variant="ghost" size="sm" onClick={resetPassword} disabled={busy} icon={<KeyRound className="h-4 w-4 text-amber-500" />}>
          重設密碼
        </Button>
      </Section>

      <Section
        title="在職狀態"
        desc={active ? "辦理離職後帳號停用，所有請假與餘額紀錄保留。" : "目前為離職狀態，可恢復在職。"}
      >
        {active ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={busy || isSelf}
            onClick={() => {
              if (!confirm(`辦理 ${name} 離職？請假與餘額紀錄完整保留，但帳號無法再登入。`)) return;
              call(`/api/admin/users/${userId}/toggle-active`, setActive(false), "已辦理離職");
            }}
            icon={<LogOut className="h-4 w-4 text-rose-500" />}
          >
            辦理離職
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => {
              if (!confirm(`將 ${name} 恢復在職？帳號將可再次登入。`)) return;
              call(`/api/admin/users/${userId}/toggle-active`, setActive(true), "已恢復在職");
            }}
            icon={<LogIn className="h-4 w-4 text-emerald-500" />}
          >
            恢復在職
          </Button>
        )}
        {isSelf && <p className="mt-2 text-[11px] text-slate-400">不能對自己辦理離職。</p>}
      </Section>

      {!active && (
        <Section
          title="歸檔與刪除"
          desc="歸檔後從員工總覽的預設清單隱藏，紀錄保留；確定不再需要時才永久刪除。"
        >
          <div className="flex flex-wrap gap-2">
            {archived ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                icon={<ArchiveRestore className="h-4 w-4 text-ios-blue" />}
                onClick={() => {
                  if (!confirm(`取消歸檔 ${name}？會還原到「已離職」，重新出現在清單。`)) return;
                  call(`/api/admin/users/${userId}/unarchive`, post, "已取消歸檔");
                }}
              >
                取消歸檔
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                icon={<Archive className="h-4 w-4 text-amber-600" />}
                onClick={() => {
                  if (!confirm(`將 ${name} 歸檔？紀錄完整保留，只是從預設清單隱藏。`)) return;
                  call(`/api/admin/users/${userId}/archive`, post, "已歸檔");
                }}
              >
                歸檔
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              icon={<Trash2 className="h-4 w-4 text-rose-600" />}
              onClick={() => {
                const withRecords = archived;
                const first = confirm(
                  withRecords
                    ? `永久刪除已歸檔的 ${name}？\n將連同所有請假 / 餘額調整 / 折發紀錄一起清除，無法還原。`
                    : `永久刪除 ${name}？\n只有在沒有任何請假、餘額調整、折發紀錄時才會成功；已有紀錄請改用歸檔。`,
                );
                if (!first) return;
                const typed = prompt(`最後確認：請輸入員工姓名「${name}」才會真的刪除`);
                if (typed !== name) {
                  if (typed !== null) toast.error("名稱不符，已取消");
                  return;
                }
                call(
                  withRecords
                    ? `/api/admin/users/${userId}/force-delete`
                    : `/api/admin/users/${userId}/safe-delete`,
                  { method: "DELETE" },
                  `已刪除 ${name}`,
                  () => router.replace("/manage"),
                );
              }}
            >
              {archived ? "永久刪除（含所有紀錄）" : "永久刪除（僅限無紀錄）"}
            </Button>
          </div>
        </Section>
      )}

      {password && <ResetPasswordDialog name={name} password={password} onClose={() => setPassword(null)} />}
    </div>
  );
}

function Section({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="glass-strong rounded-3xl p-6">
      <div className="text-sm font-semibold text-slate-900">{title}</div>
      <p className="mb-3 mt-1 text-xs text-slate-500">{desc}</p>
      {children}
    </div>
  );
}
