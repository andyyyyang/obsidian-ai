"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** 特休資格說明（HR）：HR 手動指定與雇用類型預設不同時，說明原因並可一鍵改回依雇用類型 */
export function EligibilityNote({
  userId,
  exception,
  typeLabel,
}: {
  userId: string;
  exception: "ON" | "OFF";
  typeLabel: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function reset() {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ annualLeaveOverride: null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "操作失敗");
        return;
      }
      toast.success("已改為依雇用類型");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
      <span>
        {exception === "ON"
          ? `HR 手動指定「享有特休」（雇用類型為${typeLabel}，預設不享有）`
          : `HR 手動指定「不享有特休」（雇用類型為${typeLabel}，預設享有）`}
      </span>
      <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={reset}>
        改為依雇用類型
      </Button>
    </div>
  );
}
