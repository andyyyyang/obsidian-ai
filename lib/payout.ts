import { addYears, isBefore, subDays } from "date-fns";
import { LeaveStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { entitlementForYear } from "@/lib/leave";
import { anchorSelect, resolveAnchor } from "@/lib/cycle";

export type PendingPayout = {
  userId: string;
  employeeNo: string;
  name: string;
  department: string | null;
  hireDate: Date;
  /** 已結束的週年度起始日（過去的某個週年日） */
  anniversaryYearStart: Date;
  /** 該週年度結束日（下一個週年日前一天） */
  anniversaryYearEnd: Date;
  /** 該年度未休完天數（含 admin 調整） */
  unusedDays: number;
};

/**
 * 找出所有「上一個週年度已結束、尚未結算、且仍有剩餘未休」的員工。
 * 「上一個週年度」= 員工最後一個已過完的週年度（end < today）。
 */
export async function findPendingPayouts(asOf: Date = new Date()): Promise<PendingPayout[]> {
  const users = await prisma.user.findMany({
    where: { active: true },
    select: { id: true, employeeNo: true, name: true, department: true, ...anchorSelect },
  });

  // 先在記憶體算出每人「上一個已結束週期」，再用固定 3 次查詢批次撈紀錄
  const candidates: {
    u: (typeof users)[number];
    prevStart: Date;
    prevEnd: Date;
    yearIndexAtPrev: number;
  }[] = [];

  for (const u of users) {
    const anchor = resolveAnchor(u, asOf);
    // 上一週年度的 yearIndex 必須 >= 1 才有意義（員工已滿至少 1 年）
    const elapsedYears = Math.floor(
      (asOf.getTime() - anchor.getTime()) / (365.25 * 24 * 3600 * 1000),
    );
    if (elapsedYears < 1) continue;

    // 上一個週年度起始日 = anchor + (elapsedYears - 1) 年
    const prevStart = addYears(anchor, elapsedYears - 1);
    const prevEnd = subDays(addYears(prevStart, 1), 1);

    // 必須真的已結束
    if (!isBefore(prevEnd, asOf)) continue;
    candidates.push({ u, prevStart, prevEnd, yearIndexAtPrev: elapsedYears - 1 });
  }
  if (candidates.length === 0) return [];

  const ids = candidates.map((c) => c.u.id);
  const starts = Array.from(new Set(candidates.map((c) => c.prevStart.getTime()))).map((t) => new Date(t));
  const minStart = new Date(Math.min(...candidates.map((c) => c.prevStart.getTime())));
  const maxEnd = new Date(Math.max(...candidates.map((c) => c.prevEnd.getTime())));

  const [payouts, adjustments, requests] = await Promise.all([
    prisma.leavePayout.findMany({
      where: { userId: { in: ids }, anniversaryYearStart: { in: starts } },
      select: { userId: true, anniversaryYearStart: true },
    }),
    prisma.balanceAdjustment.findMany({
      where: { userId: { in: ids }, anniversaryYearStart: { in: starts } },
      select: { userId: true, anniversaryYearStart: true, days: true },
    }),
    prisma.leaveRequest.findMany({
      where: {
        requesterId: { in: ids },
        status: LeaveStatus.APPROVED,
        startDate: { gte: minStart, lte: maxEnd },
      },
      select: { requesterId: true, startDate: true, days: true },
    }),
  ]);

  const result: PendingPayout[] = [];
  for (const { u, prevStart, prevEnd, yearIndexAtPrev } of candidates) {
    const t = prevStart.getTime();
    // 已結算過？
    if (payouts.some((p) => p.userId === u.id && p.anniversaryYearStart.getTime() === t)) continue;

    const entitlement = entitlementForYear(yearIndexAtPrev);
    const adjusted = adjustments
      .filter((a) => a.userId === u.id && a.anniversaryYearStart.getTime() === t)
      .reduce((sum, a) => sum + a.days, 0);
    const used = requests
      .filter((r) => r.requesterId === u.id && r.startDate >= prevStart && r.startDate <= prevEnd)
      .reduce((sum, r) => sum + r.days, 0);
    const unused = entitlement + adjusted - used;
    if (unused <= 0) continue;

    result.push({
      userId: u.id,
      employeeNo: u.employeeNo,
      name: u.name,
      department: u.department,
      hireDate: u.hireDate,
      anniversaryYearStart: prevStart,
      anniversaryYearEnd: prevEnd,
      unusedDays: unused,
    });
  }

  return result;
}
