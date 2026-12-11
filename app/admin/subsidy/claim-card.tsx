"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { SubmitButton } from "@/components/ui/submit-button";

/** 尚未有人設定時，第一位 HR 輸入密碼確認，成為唯一可檢視者 */
export function ClaimCard() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    try {
      const res = await fetch("/api/admin/subsidy-access/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return toast.error(data.error ?? "設定失敗");
      toast.success("已設定：只有你能查看資歷補助");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="glass-strong mx-auto max-w-md space-y-4 rounded-3xl p-6">
      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <Lock className="h-4 w-4 text-ios-indigo" />
        鎖定資歷補助
      </div>
      <p className="text-xs leading-relaxed text-slate-600">
        目前還沒有人被指定可以查看資歷補助，所以誰都看不到。輸入你的登入密碼確認後，
        <strong>只有你這個帳號</strong>能開啟這一頁（其他 HR、主管、員工都看不到，也進不去）。
        之後你可以在這一頁再指定其他人。
      </p>
      <input
        type="password"
        required
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="你的登入密碼"
        aria-label="登入密碼"
        className="input"
      />
      <SubmitButton pending={pending} loadingText="確認中…" fullWidth>
        設為只有我能看
      </SubmitButton>
    </form>
  );
}
