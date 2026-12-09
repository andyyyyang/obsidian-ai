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
