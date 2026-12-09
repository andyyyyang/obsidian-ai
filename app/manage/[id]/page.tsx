import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { differenceInDays, format } from "date-fns";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { decryptPII } from "@/lib/crypto";
import { getBalance } from "@/lib/balance";
import { seniorityAnchor } from "@/lib/cycle";
import { getCurrentAnniversaryYear } from "@/lib/leave";
import { formatService } from "@/lib/service";
import { logAudit } from "@/lib/leave-actions";
import { findPendingPayouts } from "@/lib/payout";
import { GlassCard } from "@/components/glass-card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { Tabs } from "@/components/ui/tabs";
import { ProcessForm } from "@/app/admin/payouts/process-form";
import { LeavesExpand } from "@/app/manage/_components/leaves-expand";
import type { SubordinateRow } from "@/app/manage/_components/types";
import { EditUserForm } from "./edit-form";
import { CycleCard } from "./cycle-card";
import { AdjustmentList } from "./adjustment-list";
import { AccountPanel } from "./account-panel";

export const dynamic = "force-dynamic";

const empLabels: Record<string, string> = { FULL_TIME: "正職", PART_TIME: "兼職", CONTRACT: "約聘", INTERN: "工讀 / 實習" };

export default async function StaffPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await getSession();
  if (!session.userId) redirect("/login");
  if (session.role !== "ADMIN" && session.role !== "MANAGER") redirect("/");
  const isAdmin = session.role === "ADMIN";

  const { id } = await params;
  const { tab } = await searchParams;

  const user = await prisma.user.findUnique({
    where: { id },
    include: {
      profile: true,
      manager: { select: { id: true, name: true } },
      employmentPeriods: { orderBy: { startDate: "asc" } },
    },
  });
  if (!user) notFound();
  if (!isAdmin && user.managerId !== session.userId) redirect("/manage");

  const now = new Date();
  const [balance, managers, pendingPayouts, payoutHistory, admins] = await Promise.all([
    getBalance(id),
    isAdmin
      ? prisma.user.findMany({
          where: { role: { in: ["MANAGER", "ADMIN"] }, active: true, NOT: { id } },
          select: { id: true, name: true, employeeNo: true },
          orderBy: { employeeNo: "asc" },
        })
      : Promise.resolve([]),
    isAdmin ? findPendingPayouts(now) : Promise.resolve([]),
    prisma.leavePayout.findMany({ where: { userId: id }, orderBy: { processedAt: "desc" }, take: 5 }),
    prisma.user.findMany({ where: { role: { in: ["ADMIN", "MANAGER"] } }, select: { id: true, name: true } }),
  ]);

  if (isAdmin) {
    const actorId = session.userId;
    after(() => logAudit(actorId, "PII_VIEWED", "User", id));
  }

  const adjustments = balance.year
    ? await prisma.balanceAdjustment.findMany({
        where: { userId: id, anniversaryYearStart: balance.year.start },
        orderBy: { createdAt: "desc" },
      })
    : [];
  const adminName = new Map(admins.map((a) => [a.id, a.name]));
  const myPayout = pendingPayouts.find((p) => p.userId === id) ?? null;

  const periods = user.employmentPeriods;
  const anchor = seniorityAnchor(
    { hireDate: user.hireDate, cycleAnchorDate: user.cycleAnchorDate, employmentPeriods: periods },
    now,
  );
  const base = getCurrentAnniversaryYear(anchor, now);
  const seniorityDays = Math.max(0, differenceInDays(now, anchor)) + 1;

  const override = user.cycleAnchorDate
    ? `${String(user.cycleAnchorDate.getUTCMonth() + 1).padStart(2, "0")}-${String(user.cycleAnchorDate.getUTCDate()).padStart(2, "0")}`
    : null;

  const adjustRow: SubordinateRow | null =
    balance.year && balance.annualLeaveEnabled
      ? {
          id: user.id,
          employeeNo: user.employeeNo,
          name: user.name,
          email: user.email,
          role: user.role,
          department: user.department,
          jobTitle: user.jobTitle,
          employmentType: user.employmentType,
          hireDate: user.hireDate.toISOString(),
          active: user.active,
          annualLeaveEnabled: user.annualLeaveEnabled,
          archivedAt: user.archivedAt?.toISOString() ?? null,
          managerId: user.managerId,
          managerName: user.manager?.name ?? null,
          balance: {
            entitlement: balance.entitlement,
            adjustments: balance.adjustments,
            used: balance.used,
            pending: balance.pending,
            remaining: balance.remaining,
            yearStart: balance.year.start.toISOString(),
            yearEnd: balance.year.end.toISOString(),
            annualLeaveEnabled: true,
          },
          payoutPending: null,
          pendingCount: 0,
          thisMonthUsed: 0,
        }
      : null;

  const leaveTab = (
    <div className="space-y-5">
      <GlassCard variant="strong" className="p-6">
        <div className="mb-3 text-sm font-semibold text-slate-900">本年度特休</div>
        {!balance.annualLeaveEnabled ? (
          <p className="text-sm text-slate-500">
            此員工目前不享有特休（{empLabels[user.employmentType] ?? user.employmentType}）。
            {isAdmin && "可在「資料」分頁勾選「享有特休」開啟。"}
          </p>
        ) : !balance.year ? (
          <p className="text-sm text-slate-500">
            到職 {format(user.hireDate, "yyyy-MM-dd")}，依正職年資尚未滿 6 個月，目前沒有特休。
          </p>
        ) : (
          <>
            <div className="mb-4 flex items-end justify-between gap-3">
              <div>
                <div className="text-xs uppercase tracking-wide text-slate-500">剩餘</div>
                <div className="text-5xl font-bold tracking-tight text-gradient">
                  {balance.remaining}
                  <span className="ml-1 text-sm font-normal text-slate-400">天</span>
                </div>
              </div>
              <div className="pb-1 text-right text-xs text-slate-500">
                總額 {balance.entitlement + balance.adjustments} 天
              </div>
            </div>
            <div className="grid grid-cols-4 gap-3 rounded-2xl bg-white/40 px-3 py-3 dark:bg-slate-800/30">
              <Stat label="法定" value={balance.entitlement} />
              <Stat label="調整" value={balance.adjustments} signed />
              <Stat label="已用" value={balance.used} />
              <Stat label="申請中" value={balance.pending} />
            </div>
            <p className="mt-3 text-xs text-slate-500">
              週期 {format(balance.year.start, "yyyy-MM-dd")} ~ {format(balance.year.end, "yyyy-MM-dd")}
              {override ? `（每年 ${Number(override.slice(0, 2))}/${Number(override.slice(3, 5))} 起算）` : "（依到職週年日）"}
            </p>
          </>
        )}
      </GlassCard>

      {myPayout && (
        <GlassCard variant="strong" className="border border-amber-300/50 p-5 dark:border-amber-500/20">
          <div className="mb-2 text-sm font-semibold text-amber-700 dark:text-amber-300">待結算折發</div>
          <p className="mb-3 text-xs text-slate-600 dark:text-slate-300">
            上一週期（{format(myPayout.anniversaryYearStart, "yyyy-MM-dd")} ~{" "}
            {format(myPayout.anniversaryYearEnd, "yyyy-MM-dd")}）還有 {myPayout.unusedDays} 天未休完，尚未結算。
          </p>
          <ProcessForm
            userId={user.id}
            userName={user.name}
            anniversaryYearStart={myPayout.anniversaryYearStart.toISOString()}
            unusedDays={myPayout.unusedDays}
          />
        </GlassCard>
      )}

      <div className="flex flex-wrap gap-2">
        {user.active && (
          <Button variant="ghost" size="sm" asChild>
            <Link href={`/manage/backfill?userId=${user.id}`}>補登請假</Link>
          </Button>
        )}
        <Button variant="ghost" size="sm" asChild>
          <Link href={`/calendar?focus=${user.id}`}>在月曆上查看</Link>
        </Button>
      </div>

      <AdjustmentList
        canEdit={isAdmin}
        adjustRow={adjustRow}
        items={adjustments.map((a) => ({
          id: a.id,
          days: a.days,
          reason: a.reason,
          createdAt: a.createdAt.toISOString(),
          createdByName: adminName.get(a.createdBy) ?? "—",
        }))}
      />

      {isAdmin && (
        <CycleCard
          userId={user.id}
          annualLeaveEnabled={user.annualLeaveEnabled}
          override={override}
          autoCycle={base ? { start: base.start.toISOString(), end: base.end.toISOString() } : null}
          seniority={base ? { entitlement: base.entitlement, label: `年資 ${formatService(seniorityDays)}` } : null}
        />
      )}

      <GlassCard variant="strong" className="p-6">
        <div className="mb-3 text-sm font-semibold text-slate-900">最近請假</div>
        <LeavesExpand userId={user.id} />
      </GlassCard>

      {payoutHistory.length > 0 && (
        <GlassCard variant="strong" className="p-6">
          <div className="mb-3 text-sm font-semibold text-slate-900">折發結算紀錄</div>
          <ul className="divide-y divide-white/40 text-sm dark:divide-slate-700/40">
            {payoutHistory.map((p) => (
              <li key={p.id} className="flex items-center justify-between py-2">
                <span>
                  {format(p.anniversaryYearStart, "yyyy-MM-dd")} 週期 · {p.unusedDays} 天
                </span>
                <span className="text-xs text-slate-500">
                  {p.payoutAmount != null ? `NT$ ${p.payoutAmount.toLocaleString()}` : "—"} ·{" "}
                  {format(p.processedAt, "yyyy-MM-dd")}
                </span>
              </li>
            ))}
          </ul>
        </GlassCard>
      )}
    </div>
  );

  const nationalId = isAdmin ? (decryptPII(user.profile?.nationalIdEncrypted) ?? "") : "";
  const bankAccount = isAdmin ? (decryptPII(user.profile?.bankAccountEncrypted) ?? "") : "";

  const dataTab = isAdmin ? (
    <EditUserForm
      managers={managers}
      periods={periods.map((p) => ({
        type: p.type,
        startDate: p.startDate.toISOString(),
        endDate: p.endDate?.toISOString() ?? null,
        countsTowardSeniority: p.countsTowardSeniority,
        note: p.note,
      }))}
      user={{
        id: user.id,
        employeeNo: user.employeeNo,
        email: user.email,
        name: user.name,
        role: user.role,
        hireDate: format(user.hireDate, "yyyy-MM-dd"),
        department: user.department ?? "",
        jobTitle: user.jobTitle ?? "",
        employmentType: user.employmentType,
        managerId: user.manager?.id ?? "",
        active: user.active,
        annualLeaveEnabled: user.annualLeaveEnabled,
      }}
      profile={{
        chineseName: user.profile?.chineseName ?? "",
        englishName: user.profile?.englishName ?? "",
        birthDate: user.profile?.birthDate ? format(user.profile.birthDate, "yyyy-MM-dd") : "",
        gender: user.profile?.gender ?? "",
        maritalStatus: user.profile?.maritalStatus ?? "",
        phone: user.profile?.phone ?? "",
        mobile: user.profile?.mobile ?? "",
        registeredAddress: user.profile?.registeredAddress ?? "",
        mailingAddress: user.profile?.mailingAddress ?? "",
        emergencyContactName: user.profile?.emergencyContactName ?? "",
        emergencyContactRelation: user.profile?.emergencyContactRelation ?? "",
        emergencyContactPhone: user.profile?.emergencyContactPhone ?? "",
        bankName: user.profile?.bankName ?? "",
        nationalId,
        bankAccount,
      }}
    />
  ) : null;

  const statusBadge = user.archivedAt ? "已歸檔" : user.active ? "在職" : "已離職";

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader
        title={`${user.name}（${user.employeeNo}）`}
        subtitle={`${statusBadge} · ${user.department ?? "—"} · ${user.jobTitle ?? "—"} · 主管 ${user.manager?.name ?? "—"} · 到職 ${format(user.hireDate, "yyyy-MM-dd")}`}
        back={{ href: "/manage", label: "回員工總覽" }}
      />

      {isAdmin ? (
        <Tabs
          initial={tab}
          tabs={[
            { id: "leave", label: "特休", content: leaveTab },
            { id: "data", label: "資料", content: dataTab },
            {
              id: "account",
              label: "帳號",
              content: (
                <AccountPanel
                  userId={user.id}
                  name={user.name}
                  active={user.active}
                  archived={!!user.archivedAt}
                  isSelf={user.id === session.userId}
                />
              ),
            },
          ]}
        />
      ) : (
        leaveTab
      )}
    </main>
  );
}

function Stat({
  label,
  value,
  highlight,
  signed,
}: {
  label: string;
  value: number;
  highlight?: boolean;
  signed?: boolean;
}) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-1 text-xl font-bold tracking-tight ${highlight ? "text-gradient" : "text-slate-900"}`}>
        {signed && value > 0 ? "+" : ""}
        {value}
        <span className="ml-0.5 text-[10px] font-normal text-slate-400">天</span>
      </div>
    </div>
  );
}
