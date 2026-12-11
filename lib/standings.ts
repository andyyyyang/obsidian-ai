import { LeaveStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { anchorSelect, previousCycle, resolveCycle, type AnchorInput } from "@/lib/cycle";
import { annualLeaveEligible, type EligibilitySource } from "@/lib/eligibility";
import type { AnniversaryYear } from "@/lib/leave";

/**
 * 特休「現況」的唯一計算入口：一次算出每個人本週期的餘額，以及上一週期尚未結算的折發。
 * 餘額與折發用的是同一批資料（調整、請假、結算紀錄），所以只查一次，
 * 不論人數多少固定 3 個平行查詢（呼叫端已載入員工資料時），不會再為了折發重撈一遍。
 */

export type BalanceSummary = {
  year: AnniversaryYear | null;
  entitlement: number;
  adjustments: number;
  used: number; // 已核准
  pending: number; // 申請中（不含核准）
  remaining: number; // 可申請 = entitlement + adjustments - used - pending
  annualLeaveEnabled: boolean; // 員工是否享有特休
};

export type PendingPayout = {
  userId: string;
  employeeNo: string;
  name: string;
  department: string | null;
  hireDate: Date;
  /** 已結束週期的起始日 */
  anniversaryYearStart: Date;
  /** 已結束週期的結束日 */
  anniversaryYearEnd: Date;
  /** 該週期未休完天數（含調整） */
  unusedDays: number;
};

export type Standing = { balance: BalanceSummary; payout: PendingPayout | null };

/** 計算所需的員工資料；呼叫端自己查員工時多帶這幾個欄位即可（見 standingSelect） */
export type StandingUser = AnchorInput & EligibilitySource & {
  id: string;
  employeeNo: string;
  name: string;
  department: string | null;
  active: boolean;
};

export const standingSelect = {
  id: true,
  employeeNo: true,
  name: true,
  department: true,
  active: true,
  employmentType: true,
  annualLeaveOverride: true,
  ...anchorSelect,
} as const;

const EMPTY: BalanceSummary = {
  year: null,
  entitlement: 0,
  adjustments: 0,
  used: 0,
  pending: 0,
  remaining: 0,
  annualLeaveEnabled: false,
};

const sameDay = (a: Date, b: Date) => a.getTime() === b.getTime();

/** 員工資料已在手上時使用：只再打 3 個平行查詢（調整 / 請假 / 結算） */
export async function computeStandings(
  users: StandingUser[],
  asOf: Date = new Date(),
): Promise<Map<string, Standing>> {
  const out = new Map<string, Standing>();
  if (users.length === 0) return out;

  const cycles = new Map<string, AnniversaryYear>();
  const prevs = new Map<string, NonNullable<ReturnType<typeof previousCycle>>>();
  for (const u of users) {
    if (annualLeaveEligible(u)) {
      const year = resolveCycle(u, asOf);
      if (year) cycles.set(u.id, year);
    }
    // 折發只看在職員工（與過去行為一致）
    if (u.active) {
      const prev = previousCycle(u, asOf);
      if (prev) prevs.set(u.id, prev);
    }
  }

  const starts = new Map<number, Date>();
  const times: number[] = [];
  for (const y of cycles.values()) {
    starts.set(y.start.getTime(), y.start);
    times.push(y.start.getTime(), y.end.getTime());
  }
  for (const p of prevs.values()) {
    starts.set(p.start.getTime(), p.start);
    times.push(p.start.getTime(), p.end.getTime());
  }

  const ids = users.map((u) => u.id);
  const hasRange = times.length > 0;
  const [adjustments, requests, payouts] = hasRange
    ? await Promise.all([
        prisma.balanceAdjustment.findMany({
          where: { userId: { in: ids }, anniversaryYearStart: { in: Array.from(starts.values()) } },
          select: { userId: true, anniversaryYearStart: true, days: true },
        }),
        prisma.leaveRequest.findMany({
          where: {
            requesterId: { in: ids },
            status: { in: [LeaveStatus.APPROVED, LeaveStatus.PENDING] },
            startDate: { gte: new Date(Math.min(...times)), lte: new Date(Math.max(...times)) },
          },
          select: { requesterId: true, status: true, days: true, startDate: true },
        }),
        prisma.leavePayout.findMany({
          where: {
            userId: { in: Array.from(prevs.keys()) },
            anniversaryYearStart: { in: Array.from(prevs.values()).map((p) => p.start) },
          },
          select: { userId: true, anniversaryYearStart: true },
        }),
      ])
    : [[], [], []];

  for (const u of users) {
    // 餘額
    let balance: BalanceSummary = { ...EMPTY, annualLeaveEnabled: annualLeaveEligible(u) };
    const year = cycles.get(u.id);
    if (year) {
      const adj = adjustments
        .filter((a) => a.userId === u.id && sameDay(a.anniversaryYearStart, year.start))
        .reduce((s, a) => s + a.days, 0);
      let used = 0;
      let pending = 0;
      for (const r of requests) {
        if (r.requesterId !== u.id || r.startDate < year.start || r.startDate > year.end) continue;
        if (r.status === LeaveStatus.APPROVED) used += r.days;
        else pending += r.days;
      }
      balance = {
        year,
        entitlement: year.entitlement,
        adjustments: adj,
        used,
        pending,
        remaining: year.entitlement + adj - used - pending,
        annualLeaveEnabled: true,
      };
    }

    // 上一週期未結算折發
    let payout: PendingPayout | null = null;
    const prev = prevs.get(u.id);
    if (prev && !payouts.some((p) => p.userId === u.id && sameDay(p.anniversaryYearStart, prev.start))) {
      const adjusted = adjustments
        .filter((a) => a.userId === u.id && sameDay(a.anniversaryYearStart, prev.start))
        .reduce((s, a) => s + a.days, 0);
      const used = requests
        .filter(
          (r) =>
            r.requesterId === u.id &&
            r.status === LeaveStatus.APPROVED &&
            r.startDate >= prev.start &&
            r.startDate <= prev.end,
        )
        .reduce((s, r) => s + r.days, 0);
      const unused = prev.entitlement + adjusted - used;
      if (unused > 0) {
        payout = {
          userId: u.id,
          employeeNo: u.employeeNo,
          name: u.name,
          department: u.department,
          hireDate: u.hireDate,
          anniversaryYearStart: prev.start,
          anniversaryYearEnd: prev.end,
          unusedDays: unused,
        };
      }
    }

    out.set(u.id, { balance, payout });
  }
  return out;
}

/** 只有 id 時使用：先載入員工（關聯一次帶出），再計算 */
export async function loadStandings(
  userIds: string[],
  asOf: Date = new Date(),
): Promise<Map<string, Standing>> {
  if (userIds.length === 0) return new Map();
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: standingSelect,
  });
  const out = await computeStandings(users, asOf);
  // 查無此人的 id 回傳空餘額，呼叫端不必處理 undefined
  for (const id of userIds) {
    if (!out.has(id)) out.set(id, { balance: { ...EMPTY }, payout: null });
  }
  return out;
}
