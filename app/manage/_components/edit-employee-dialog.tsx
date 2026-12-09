"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { format } from "date-fns";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogHeader } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import type { SubordinateRow } from "./types";

type Manager = { id: string; name: string; employeeNo: string };

/**
 * 在管理工具內直接編輯員工常用資料，不用跳頁。
 * 個資 / 銀行 / 年資經歷段 / 特休週期起算日這些低頻欄位，仍走完整編輯頁。
 */
export function EditEmployeeDialog({
  row,
  meId,
  onClose,
  onSaved,
}: {
  row: SubordinateRow;
  meId: string;
  onClose: () => void;
  onSaved: (patch: Partial<SubordinateRow>) => void;
}) {
  const isSelf = row.id === meId;
  const [form, setForm] = useState({
    name: row.name,
    email: row.email,
    role: row.role as string,
    department: row.department ?? "",
    jobTitle: row.jobTitle ?? "",
    employmentType: row.employmentType,
    hireDate: format(new Date(row.hireDate), "yyyy-MM-dd"),
    managerId: row.managerId ?? "",
    annualLeaveEnabled: row.annualLeaveEnabled,
  });
  const [managers, setManagers] = useState<Manager[] | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/admin/managers");
      const data = await res.json().catch(() => ({ managers: [] }));
      if (!cancelled) setManagers((data.managers ?? []).filter((m: Manager) => m.id !== row.id));
    })();
    return () => {
      cancelled = true;
    };
  }, [row.id]);

  function set<K extends keyof typeof form>(k: K, v: (typeof form)[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim()) {
      toast.error("姓名與 Email 不能空白");
      return;
    }
    setPending(true);
    try {
      const body = {
        name: form.name.trim(),
        email: form.email.trim(),
        role: form.role,
        department: form.department.trim() || null,
        jobTitle: form.jobTitle.trim() || null,
        employmentType: form.employmentType,
        hireDate: form.hireDate,
        managerId: form.managerId || null,
        annualLeaveEnabled: form.annualLeaveEnabled,
      };
      const res = await fetch(`/api/admin/users/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "更新失敗");
        return;
      }
      toast.success("已更新員工資料");
      onSaved({
        name: body.name,
        email: body.email,
        role: body.role as SubordinateRow["role"],
        department: body.department,
        jobTitle: body.jobTitle,
        employmentType: body.employmentType,
        hireDate: new Date(`${body.hireDate}T00:00:00.000Z`).toISOString(),
        managerId: body.managerId,
        managerName: managers?.find((m) => m.id === body.managerId)?.name ?? null,
        annualLeaveEnabled: body.annualLeaveEnabled,
      });
      onClose();
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      variant="sheet"
      maxWidth="lg"
      className="max-h-[90dvh] overflow-y-auto overscroll-contain"
    >
      <DialogHeader
        icon={<Pencil className="h-5 w-5 text-ios-indigo" />}
        title={`編輯 ${row.name}`}
        subtitle={`員編 ${row.employeeNo}（員編不可更改）`}
        onClose={onClose}
      />
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="姓名 *">
            <input value={form.name} onChange={(e) => set("name", e.target.value)} className="input" required />
          </Field>
          <Field label="Email *">
            <input
              type="email"
              value={form.email}
              onChange={(e) => set("email", e.target.value)}
              className="input"
              required
            />
          </Field>
          <Field label="部門">
            <input value={form.department} onChange={(e) => set("department", e.target.value)} className="input" />
          </Field>
          <Field label="職稱">
            <input value={form.jobTitle} onChange={(e) => set("jobTitle", e.target.value)} className="input" />
          </Field>
          <Field label="雇用類型">
            <select
              value={form.employmentType}
              onChange={(e) => set("employmentType", e.target.value)}
              className="input"
            >
              <option value="FULL_TIME">正職</option>
              <option value="PART_TIME">兼職</option>
              <option value="CONTRACT">約聘</option>
              <option value="INTERN">工讀 / 實習</option>
            </select>
          </Field>
          <Field label="到職日 *">
            <input
              type="date"
              value={form.hireDate}
              onChange={(e) => set("hireDate", e.target.value)}
              className="input"
              required
            />
          </Field>
          <Field label="直屬主管">
            <select
              value={form.managerId}
              onChange={(e) => set("managerId", e.target.value)}
              className="input"
              disabled={managers === null}
            >
              <option value="">— 無 —</option>
              {/* 載入前先放目前主管，避免閃成「無」 */}
              {managers === null && row.managerId && (
                <option value={row.managerId}>{row.managerName ?? "載入中…"}</option>
              )}
              {(managers ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}（{m.employeeNo}）
                </option>
              ))}
            </select>
          </Field>
          <Field label="角色">
            <select
              value={form.role}
              onChange={(e) => set("role", e.target.value)}
              className="input"
              disabled={isSelf}
            >
              <option value="EMPLOYEE">員工</option>
              <option value="MANAGER">主管</option>
              <option value="ADMIN">HR / Admin</option>
            </select>
            {isSelf && <span className="mt-1 block text-[11px] text-slate-400">不能更改自己的角色</span>}
          </Field>
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.annualLeaveEnabled}
            onChange={(e) => set("annualLeaveEnabled", e.target.checked)}
            className="h-4 w-4 rounded"
          />
          享有特休
        </label>

        <div className="rounded-xl bg-slate-100/60 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/40 dark:text-slate-300">
          個人資料、銀行 / 證件、年資經歷段、特休週期起算日請到{" "}
          <Link href={`/admin/users/${row.id}`} className="font-medium text-ios-blue hover:underline">
            完整編輯頁
          </Link>
          。
        </div>

        <div className="flex justify-end">
          <SubmitButton pending={pending} loadingText="儲存中…">
            儲存
          </SubmitButton>
        </div>
      </form>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500">{label}</span>
      {children}
    </label>
  );
}
