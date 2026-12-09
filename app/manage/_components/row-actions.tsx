"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ClipboardList, Mail, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Popover } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { CalendarIcon, CalendarPlusIcon, WalletIcon } from "@/components/icons/glass-icons";
import { AdjustBalanceDialog } from "./adjust-balance-dialog";
import type { SubordinateRow } from "./types";

/**
 * 員工列的快捷選單。只放「跳轉」與「調整餘額」這類高頻小動作；
 * 在離職、歸檔、刪除、重設密碼、編輯資料都集中在個人頁，避免同一件事在兩處各寫一份。
 */
export function RowActions({ row, isAdmin }: { row: SubordinateRow; isAdmin: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  return (
    <>
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        align="end"
        width="13rem"
        trigger={
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setOpen((o) => !o)}
            icon={<MoreHorizontal className="h-4 w-4" />}
            aria-label="操作選單"
          />
        }
      >
        <div className="space-y-0.5">
          {row.active && (
            <MenuItem
              icon={<CalendarPlusIcon className="h-4 w-4" />}
              label="補登請假"
              onClick={() => go(`/manage/backfill?userId=${row.id}`)}
            />
          )}
          <MenuItem
            icon={<ClipboardList className="h-4 w-4 text-ios-blue" />}
            label={row.pendingCount > 0 ? `待審申請（${row.pendingCount}）` : "待審申請"}
            onClick={() => go("/approvals")}
          />
          <MenuItem
            icon={<CalendarIcon className="h-4 w-4" />}
            label="在月曆上查看"
            onClick={() => go(`/calendar?focus=${row.id}`)}
          />
          <MenuItem
            icon={<Mail className="h-4 w-4 text-slate-400" />}
            label="複製 Email"
            onClick={async () => {
              setOpen(false);
              try {
                await navigator.clipboard.writeText(row.email);
                toast.success("已複製 Email");
              } catch {
                toast.error("複製失敗");
              }
            }}
          />
          {isAdmin && (
            <MenuItem
              icon={<WalletIcon className="h-4 w-4" />}
              label="調整特休餘額"
              disabled={!row.balance.annualLeaveEnabled || !row.balance.yearStart}
              onClick={() => {
                setOpen(false);
                setAdjustOpen(true);
              }}
            />
          )}
        </div>
      </Popover>

      {adjustOpen && (
        <AdjustBalanceDialog target={row} onClose={() => setAdjustOpen(false)} onAdjusted={() => router.refresh()} />
      )}
    </>
  );
}

function MenuItem({
  icon,
  label,
  onClick,
  disabled,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition hover:bg-white/70 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-slate-800/50"
    >
      <span className="flex-shrink-0">{icon}</span>
      <span className="flex-1 text-slate-700 dark:text-slate-200">{label}</span>
    </button>
  );
}
