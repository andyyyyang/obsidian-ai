import { effectiveHireDate, type Period } from "@/lib/service";

/**
 * 特休週期的「起算日」唯一來源。
 * HR 手動指定的 cycleAnchorDate 優先；否則依經歷段推算的等效到職日，最後才是 hireDate。
 * 餘額、請假檢查、調整、折發都必須走這裡，週期才不會各算各的。
 */
export type AnchorInput = {
  hireDate: Date;
  cycleAnchorDate: Date | null;
  employmentPeriods: Period[];
};

export function resolveAnchor(u: AnchorInput, asOf: Date = new Date()): Date {
  return u.cycleAnchorDate ?? effectiveHireDate(u.hireDate, u.employmentPeriods, asOf);
}

export const anchorSelect = {
  hireDate: true,
  cycleAnchorDate: true,
  employmentPeriods: {
    select: { type: true, startDate: true, endDate: true, countsTowardSeniority: true },
  },
} as const;
