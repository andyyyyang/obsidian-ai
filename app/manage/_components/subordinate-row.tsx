"use client";

import Link from "next/link";
import { format } from "date-fns";
import { ChevronRight } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { RowActions } from "./row-actions";
import type { SubordinateRow as Row } from "./types";

/** 員工總覽的一列：點整列進個人頁；批次模式下點整列是勾選。 */
export function SubordinateRow({
  row,
  isAdmin,
  batchMode,
  selected,
  onToggleSelected,
}: {
  row: Row;
  isAdmin: boolean;
  batchMode: boolean;
  selected: boolean;
  onToggleSelected: () => void;
}) {
  const total = row.balance.entitlement + row.balance.adjustments;
  const tone = balanceTone(row.balance.remaining, total);

  const body = (
    <>
      <Avatar name={row.name} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium text-slate-900">{row.name}</span>
          <span className="text-xs font-normal text-slate-500">{row.employeeNo}</span>
          {row.role !== "EMPLOYEE" && (
            <span className="rounded-full bg-ios-indigo/15 px-1.5 py-0.5 text-[10px] font-semibold text-ios-indigo">
              {row.role === "MANAGER" ? "主管" : "HR"}
            </span>
          )}
          {!row.active && !row.archivedAt && (
            <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-700/50 dark:text-slate-300">
              已離職
            </span>
          )}
          {row.archivedAt && (
            <span className="rounded-full bg-amber-100/80 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
              已歸檔
            </span>
          )}
          {row.pendingCount > 0 && (
            <span className="rounded-full bg-amber-100/80 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
              {row.pendingCount} 筆待審
            </span>
          )}
          {row.payoutPending != null && (
            <span className="rounded-full bg-rose-100/80 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
              待結算 {row.payoutPending} 天
            </span>
          )}
          {row.thisMonthUsed > 0 && (
            <span className="rounded-full bg-ios-blue/10 px-1.5 py-0.5 text-[10px] font-semibold text-ios-blue">
              本月 {row.thisMonthUsed} 天
            </span>
          )}
        </div>
        {row.leaveException && (
          <div className="mt-0.5">
            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
              {row.leaveException === "ON" ? "手動享有特休" : "手動不享有特休"}
            </span>
          </div>
        )}
        <div className="mt-0.5 truncate text-xs text-slate-500">
          {row.department ?? "—"} · {row.jobTitle ?? "—"} · 到職 {format(new Date(row.hireDate), "yyyy-MM-dd")}
        </div>
      </div>

      {row.balance.annualLeaveEnabled && row.balance.yearStart ? (
        <div className="hidden flex-shrink-0 text-right sm:block">
          <div className="text-[10px] uppercase tracking-wide text-slate-400">剩餘</div>
          <div className={`text-xl font-bold tabular-nums ${tone}`}>{row.balance.remaining}</div>
          <div className="text-[10px] text-slate-400">/ {total} 天</div>
        </div>
      ) : (
        <div className="hidden flex-shrink-0 text-right text-[10px] text-slate-400 sm:block">
          {row.balance.annualLeaveEnabled ? "未滿 6 個月" : "無特休"}
        </div>
      )}

      {!batchMode && <ChevronRight className="h-4 w-4 flex-shrink-0 text-slate-400" />}
    </>
  );

  return (
    <li
      className={
        "glass-subtle overflow-hidden rounded-2xl transition " +
        (row.active ? "" : "opacity-70 ") +
        (selected ? "ring-2 ring-ios-blue/40" : "")
      }
    >
      <div className="flex items-center gap-1 pr-2">
        {batchMode ? (
          <button
            type="button"
            onClick={onToggleSelected}
            aria-pressed={selected}
            aria-label={`選取 ${row.name}`}
            className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-left md:px-4 md:py-3.5"
          >
            <input type="checkbox" checked={selected} readOnly tabIndex={-1} className="h-4 w-4 flex-shrink-0 rounded" />
            {body}
          </button>
        ) : (
          <Link
            href={`/manage/${row.id}`}
            className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3 hover:bg-white/30 md:px-4 md:py-3.5 dark:hover:bg-slate-700/20"
          >
            {body}
          </Link>
        )}
        <div className="flex-shrink-0">
          <RowActions row={row} isAdmin={isAdmin} />
        </div>
      </div>

      {row.balance.annualLeaveEnabled && row.balance.yearStart && (
        <div className="flex items-center justify-between border-t border-white/30 bg-white/20 px-4 py-2 text-xs sm:hidden dark:border-slate-700/40 dark:bg-slate-800/20">
          <span className="text-slate-500">本年度特休</span>
          <span>
            剩餘 <strong className={tone}>{row.balance.remaining}</strong>
            <span className="text-slate-400"> / {total} 天</span>
          </span>
        </div>
      )}
    </li>
  );
}

function balanceTone(remaining: number, total: number): string {
  if (total <= 0) return "text-slate-500";
  const ratio = remaining / total;
  if (ratio >= 0.6) return "text-emerald-600 dark:text-emerald-400";
  if (ratio >= 0.3) return "text-ios-blue";
  if (ratio > 0) return "text-amber-600 dark:text-amber-400";
  return "text-rose-600 dark:text-rose-400";
}
