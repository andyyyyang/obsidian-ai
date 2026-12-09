import { differenceInMonths } from "date-fns";

/** 到職日到基準日的完整月數（不足一個月不計；基準日早於到職日為 0） */
export function seniorityMonths(hireDate: Date, referenceDate: Date): number {
  return Math.max(0, differenceInMonths(referenceDate, hireDate));
}

/** 71 個月 → "5 年 11 個月" */
export function formatSeniority(months: number): string {
  const m = Math.max(0, Math.round(months));
  return `${Math.floor(m / 12)} 年 ${m % 12} 個月`;
}

/** 補助獎金 = 年資月數（含調整）× 每月補助金額 */
export function subsidyBonus(months: number, ratePerMonth: number): number {
  return Math.max(0, months) * ratePerMonth;
}

export type SubsidyCategory = "FULL_TIME" | "PART_TIME" | "MIXED";

export const SUBSIDY_CATEGORY_LABEL: Record<SubsidyCategory, string> = {
  FULL_TIME: "正職",
  PART_TIME: "工讀",
  MIXED: "混合",
};

/**
 * 依任職紀錄判定補助類別：
 * - 同時有「正職」與「工讀」紀錄 → 混合
 * - 只有工讀（兼職 / 實習）→ 工讀
 * - 其餘 → 正職（含約聘）
 * 沒有任職經歷段時，退回看目前的雇用類型。
 */
export function autoSubsidyCategory(
  employmentType: string,
  periodTypes: string[],
): SubsidyCategory {
  const types = periodTypes.length > 0 ? periodTypes : [employmentType];
  const isPart = (t: string) => t === "PART_TIME" || t === "INTERN";
  const hasPart = types.some(isPart);
  const hasFull = types.some((t) => !isPart(t));
  if (hasPart && hasFull) return "MIXED";
  return hasPart ? "PART_TIME" : "FULL_TIME";
}

export type SubsidyRates = Record<SubsidyCategory, number>;
