import { prisma } from "@/lib/prisma";
import { getCurrentAnniversaryYear, type AnniversaryYear } from "@/lib/leave";
import { anchorSelect, resolveAnchor } from "@/lib/cycle";
import { LeaveStatus } from "@prisma/client";

export type BalanceSummary = {
  year: AnniversaryYear | null;
  entitlement: number;
  adjustments: number;
  used: number; // 已核准
  pending: number; // 申請中（不含核准）
  remaining: number; // 可申請 = entitlement + adjustments - used - pending
  annualLeaveEnabled: boolean; // 員工是否享有特休
};

const EMPTY: BalanceSummary = {
  year: null,
  entitlement: 0,
  adjustments: 0,
  used: 0,
  pending: 0,
  remaining: 0,
  annualLeaveEnabled: false,
};

/**
 * 一次算出多位員工於基準日所在週期的特休餘額。
 * 不論人數多少都只打 3 次 DB（使用者 / 調整 / 請假），取代過去「每人 3 次」的 N+1。
 */
export async function getBalances(
  userIds: string[],
  asOf: Date = new Date(),
): Promise<Map<string, BalanceSummary>> {
  const out = new Map<string, BalanceSummary>();
  if (userIds.length === 0) return out;

  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, annualLeaveEnabled: true, ...anchorSelect },
  });

  const years = new Map<string, AnniversaryYear>();
  for (const u of users) {
    if (!u.annualLeaveEnabled) {
      out.set(u.id, { ...EMPTY });
      continue;
    }
    const year = getCurrentAnniversaryYear(resolveAnchor(u, asOf), asOf);
    if (!year) {
      out.set(u.id, { ...EMPTY, annualLeaveEnabled: true });
      continue;
    }
    years.set(u.id, year);
  }

  if (years.size > 0) {
    const ids = Array.from(years.keys());
    const starts = Array.from(new Set(Array.from(years.values()).map((y) => y.start.getTime()))).map(
      (t) => new Date(t),
    );
    const minStart = new Date(Math.min(...Array.from(years.values()).map((y) => y.start.getTime())));
    const maxEnd = new Date(Math.max(...Array.from(years.values()).map((y) => y.end.getTime())));

    const [adjustments, requests] = await Promise.all([
      prisma.balanceAdjustment.findMany({
        where: { userId: { in: ids }, anniversaryYearStart: { in: starts } },
        select: { userId: true, anniversaryYearStart: true, days: true },
      }),
      prisma.leaveRequest.findMany({
        where: {
          requesterId: { in: ids },
          status: { in: [LeaveStatus.APPROVED, LeaveStatus.PENDING] },
          startDate: { gte: minStart, lte: maxEnd },
        },
        select: { requesterId: true, status: true, days: true, startDate: true },
      }),
    ]);

    for (const [id, year] of years) {
      const adj = adjustments
        .filter((a) => a.userId === id && a.anniversaryYearStart.getTime() === year.start.getTime())
        .reduce((s, a) => s + a.days, 0);
      let used = 0;
      let pending = 0;
      for (const r of requests) {
        if (r.requesterId !== id) continue;
        if (r.startDate < year.start || r.startDate > year.end) continue;
        if (r.status === LeaveStatus.APPROVED) used += r.days;
        else pending += r.days;
      }
      out.set(id, {
        year,
        entitlement: year.entitlement,
        adjustments: adj,
        used,
        pending,
        remaining: year.entitlement + adj - used - pending,
        annualLeaveEnabled: true,
      });
    }
  }

  for (const id of userIds) {
    if (!out.has(id)) out.set(id, { ...EMPTY });
  }
  return out;
}

/**
 * 計算指定員工於指定基準日所在週年度的特休餘額。
 */
export async function getBalance(userId: string, asOf: Date = new Date()): Promise<BalanceSummary> {
  const map = await getBalances([userId], asOf);
  return map.get(userId) ?? { ...EMPTY };
}
