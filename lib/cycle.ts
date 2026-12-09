import { addYears, isBefore, subDays } from "date-fns";
import { effectiveHireDate, type Period } from "@/lib/service";
import { entitlementForYear, getCurrentAnniversaryYear, type AnniversaryYear } from "@/lib/leave";

/**
 * 特休週期的唯一計算來源（餘額、請假檢查、補登、調整、折發都走這裡）。
 *
 * 兩件事刻意分開：
 * - 法定天數：永遠依「實際正職年資」（等效到職日）算，HR 不能用起算日灌高年資。
 * - 週期範圍：預設是到職週年日；HR 指定 cycleAnchorDate 後改成「每年從該月日起算」
 *   （例如 01/01 → 1/1 ~ 12/31），只取月與日，年份忽略。
 */
export type AnchorInput = {
  hireDate: Date;
  cycleAnchorDate: Date | null;
  employmentPeriods: Period[];
};

export const anchorSelect = {
  hireDate: true,
  cycleAnchorDate: true,
  employmentPeriods: {
    select: { type: true, startDate: true, endDate: true, countsTowardSeniority: true },
  },
} as const;

const DAY = 86400000;

/** 依經歷段推算的等效到職日（年資基準，與 cycleAnchorDate 無關） */
export function seniorityAnchor(u: AnchorInput, asOf: Date = new Date()): Date {
  return effectiveHireDate(u.hireDate, u.employmentPeriods, asOf);
}

/** 手動指定的月/日在 asOf 當下所屬的曆年週期（UTC，與資料庫存的日期一致） */
export function calendarCycle(anchor: Date, asOf: Date): { start: Date; end: Date } {
  const m = anchor.getUTCMonth();
  const d = anchor.getUTCDate();
  let y = asOf.getUTCFullYear();
  let start = new Date(Date.UTC(y, m, d));
  if (start.getTime() > asOf.getTime()) {
    y -= 1;
    start = new Date(Date.UTC(y, m, d));
  }
  const end = new Date(Date.UTC(y + 1, m, d) - DAY);
  return { start, end };
}

/** asOf 當下所屬的特休週期；未滿 6 個月（無特休）回傳 null */
export function resolveCycle(u: AnchorInput, asOf: Date = new Date()): AnniversaryYear | null {
  const base = getCurrentAnniversaryYear(seniorityAnchor(u, asOf), asOf);
  if (!u.cycleAnchorDate || !base) return base;
  const { start, end } = calendarCycle(u.cycleAnchorDate, asOf);
  return { yearIndex: base.yearIndex, entitlement: base.entitlement, start, end };
}

/** 「上一個已結束的週期」與其法定天數，折發結算用；沒有則 null */
export function previousCycle(
  u: AnchorInput,
  asOf: Date = new Date(),
): { start: Date; end: Date; entitlement: number } | null {
  const seniority = seniorityAnchor(u, asOf);

  if (!u.cycleAnchorDate) {
    // 到職週年制：上一個週年度必須已結束，且員工已滿至少 1 年
    const elapsedYears = Math.floor(
      (asOf.getTime() - seniority.getTime()) / (365.25 * 24 * 3600 * 1000),
    );
    if (elapsedYears < 1) return null;
    const start = addYears(seniority, elapsedYears - 1);
    const end = subDays(addYears(start, 1), 1);
    if (!isBefore(end, asOf)) return null;
    return { start, end, entitlement: entitlementForYear(elapsedYears - 1) };
  }

  // 曆年制：上一週期 = 目前週期起始日往前一年；法定天數以該週期最後一天的年資為準
  const cur = calendarCycle(u.cycleAnchorDate, asOf);
  const end = new Date(cur.start.getTime() - DAY);
  const start = new Date(
    Date.UTC(cur.start.getUTCFullYear() - 1, cur.start.getUTCMonth(), cur.start.getUTCDate()),
  );
  const base = getCurrentAnniversaryYear(seniorityAnchor(u, end), end);
  if (!base) return null;
  return { start, end, entitlement: base.entitlement };
}
