import { LeaveStatus } from "@prisma/client";
import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getBalances } from "@/lib/balance";
import { findPendingPayouts } from "@/lib/payout";
import Link from "next/link";
import { GlassCard } from "@/components/glass-card";
import { Button } from "@/components/ui/button";
import { CalendarPlusIcon, UserPlusIcon } from "@/components/icons/glass-icons";
import { SubordinatesList } from "./_components/subordinates-list";
import type { SubordinateRow } from "./_components/types";

export const dynamic = "force-dynamic";

export default async function ManageHome({
  searchParams,
}: {
  searchParams: Promise<{ f?: string }>;
}) {
  const { f } = await searchParams;
  const session = await getSession();
  const isAdmin = session.role === "ADMIN";

  const where = isAdmin ? {} : { managerId: session.userId };

  const subs = await prisma.user.findMany({
      where,
      orderBy: { employeeNo: "asc" },
      select: {
        id: true,
        employeeNo: true,
        name: true,
        email: true,
        role: true,
        department: true,
        jobTitle: true,
        employmentType: true,
        hireDate: true,
        active: true,
        annualLeaveEnabled: true,
        archivedAt: true,
        managerId: true,
        manager: { select: { name: true } },
      },
    });

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);

  // 全部員工的餘額 / 待審 / 本月已用各只打一次 DB（過去是每人 5~6 次）
  const ids = subs.map((u) => u.id);
  const [balances, pendingGroups, monthGroups, payouts] = await Promise.all([
    getBalances(ids),
    prisma.leaveRequest.groupBy({
      by: ["requesterId"],
      where: { requesterId: { in: ids }, status: LeaveStatus.PENDING },
      _count: { _all: true },
    }),
    prisma.leaveRequest.groupBy({
      by: ["requesterId"],
      where: {
        requesterId: { in: ids },
        status: LeaveStatus.APPROVED,
        startDate: { gte: monthStart, lt: monthEnd },
      },
      _sum: { days: true },
    }),
    isAdmin ? findPendingPayouts(now) : Promise.resolve([]),
  ]);
  const payoutMap = new Map(payouts.map((p) => [p.userId, p.unusedDays]));
  const pendingMap = new Map(pendingGroups.map((g) => [g.requesterId, g._count._all]));
  const monthMap = new Map(monthGroups.map((g) => [g.requesterId, g._sum.days ?? 0]));

  const rows: SubordinateRow[] = subs.map((u) => {
    const bal = balances.get(u.id)!;
    return {
      id: u.id,
      employeeNo: u.employeeNo,
      name: u.name,
      email: u.email,
      role: u.role,
      department: u.department,
      jobTitle: u.jobTitle,
      employmentType: u.employmentType,
      hireDate: u.hireDate.toISOString(),
      active: u.active,
      annualLeaveEnabled: u.annualLeaveEnabled,
      archivedAt: u.archivedAt?.toISOString() ?? null,
      managerId: u.managerId,
      managerName: u.manager?.name ?? null,
      balance: {
        entitlement: bal.entitlement,
        adjustments: bal.adjustments,
        used: bal.used,
        pending: bal.pending,
        remaining: bal.remaining,
        yearStart: bal.year?.start.toISOString() ?? null,
        yearEnd: bal.year?.end.toISOString() ?? null,
        annualLeaveEnabled: bal.annualLeaveEnabled,
      },
      payoutPending: payoutMap.get(u.id) ?? null,
      pendingCount: pendingMap.get(u.id) ?? 0,
      thisMonthUsed: monthMap.get(u.id) ?? 0,
    };
  });

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">員工總覽</h1>
        <div className="flex gap-2">
          <Button variant="primary" size="sm" asChild>
            <Link href={isAdmin ? "/admin/users/new" : "/manage/users/new"}>
              <UserPlusIcon className="h-4 w-4" />
              新增員工
            </Link>
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/manage/backfill">
              <CalendarPlusIcon className="h-4 w-4" />
              補登請假
            </Link>
          </Button>
        </div>
      </div>
      <p className="mb-6 text-sm text-slate-500">
        {isAdmin ? "所有員工與特休狀況。點任何一位進入個人頁，可看特休、編輯資料、管理帳號。" : "你的直屬員工與特休狀況。點任何一位查看詳情。"}
      </p>

      <GlassCard variant="strong" className="p-4 md:p-6">
        <SubordinatesList
          initialRows={rows}
          isAdmin={isAdmin}
          initialQuick={f === "low" || f === "pending" || f === "payout" ? f : "all"}
        />
      </GlassCard>
    </main>
  );
}
