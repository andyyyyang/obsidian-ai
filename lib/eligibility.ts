import type { EmploymentType } from "@prisma/client";

/**
 * 「是否享有特休」的唯一判斷處。
 *
 * 不再另外存一個會和雇用類型脫節的 true/false，而是：
 * - 預設：依雇用類型（正職享有；工讀 / 兼職 / 約聘 / 實習不享有）
 * - HR 可針對個人明確指定「強制享有」或「強制不享有」（annualLeaveOverride）
 * 所以改雇用類型時，資格自動跟著變；只有 HR 明確指定的例外才會固定不動。
 */
export type EligibilitySource = {
  employmentType: EmploymentType;
  annualLeaveOverride: boolean | null;
};

export function defaultAnnualLeave(employmentType: EmploymentType): boolean {
  return employmentType === "FULL_TIME";
}

export function annualLeaveEligible(u: EligibilitySource): boolean {
  return u.annualLeaveOverride ?? defaultAnnualLeave(u.employmentType);
}

/** HR 的指定與雇用類型預設不同，才算「例外」（需要留意的狀態）；沒指定或與預設相同則為 null */
export function eligibilityException(u: EligibilitySource): "ON" | "OFF" | null {
  if (u.annualLeaveOverride === null) return null;
  return u.annualLeaveOverride === defaultAnnualLeave(u.employmentType) ? null : u.annualLeaveOverride ? "ON" : "OFF";
}

export const EMPLOYMENT_TYPE_LABEL: Record<EmploymentType, string> = {
  FULL_TIME: "正職",
  PART_TIME: "兼職",
  CONTRACT: "約聘",
  INTERN: "工讀 / 實習",
};
