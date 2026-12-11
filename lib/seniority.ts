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

/** 只有正職、工讀兩種金額；混合的人依各自的月數分別乘上這兩個金額 */
export type SubsidyRates = { FULL_TIME: number; PART_TIME: number };

export type SubsidyIntent = "YES" | "NO";
export type SubsidyPayment = "ONE_TIME" | "INSTALLMENT";
export const SUBSIDY_INTENT_LABEL: Record<SubsidyIntent, string> = { YES: "參加", NO: "不參加" };
export const SUBSIDY_PAYMENT_LABEL: Record<SubsidyPayment, string> = { ONE_TIME: "一次付清", INSTALLMENT: "分期" };

export type SubsidyPeriod = { type: string; startDate: string; endDate: string | null }; // yyyy-MM-dd

const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00`);
const isPartType = (t: string) => t === "PART_TIME" || t === "INTERN";

/**
 * 依任職經歷段，把到基準日為止的年資拆成「正職月數」與「工讀月數」。
 * 每段先裁在「到職日 ~ 基準日」內（結束日含當天），再各自取完整月數後加總；
 * 經歷段之間的空窗不計入。工讀 = 兼職 / 實習，其餘（正職、約聘）算正職。
 */
export function splitSeniorityMonths(
  periods: SubsidyPeriod[],
  hireDate: Date,
  referenceDate: Date,
): { fullTime: number; partTime: number } {
  let fullTime = 0;
  let partTime = 0;
  for (const p of periods) {
    const start = day(p.startDate) > hireDate ? day(p.startDate) : hireDate;
    const endIncl = p.endDate ? new Date(day(p.endDate).getTime() + 86_400_000) : referenceDate;
    const end = endIncl < referenceDate ? endIncl : referenceDate;
    if (end <= start) continue;
    const m = differenceInMonths(end, start);
    if (isPartType(p.type)) partTime += m;
    else fullTime += m;
  }
  return { fullTime, partTime };
}

export type SubsidyInput = {
  category: SubsidyCategory;
  hireDate: Date;
  referenceDate: Date;
  periods: SubsidyPeriod[];
  adjustMonths: number; // 非混合：年資調整（月）
  ftOverride: number | null; // 混合：手動正職月數
  ptOverride: number | null; // 混合：手動工讀月數
  rates: SubsidyRates;
  tripCost: number;
};

export type SubsidyResult = {
  baseMonths: number; // 到職日到基準日的完整月數
  ftMonths: number; // 計入正職金額的月數（混合：正職段；正職類：全部；工讀類：0）
  ptMonths: number; // 計入工讀金額的月數
  months: number; // 計算月數合計
  bonus: number; // 補助獎金（未封頂）
  subsidy: number; // 實際補助 = min(補助獎金, 旅遊金額)
  payable: number; // 補貼後自付 = 旅遊金額 − 實際補助
};

/**
 * 單一員工的補助計算（頁面、圖片、測試共用）：
 * - 正職 / 工讀：計算月數（年資 ± 調整）× 該類別金額
 * - 混合：正職月數 × 正職金額 + 工讀月數 × 工讀金額（月數由經歷段自動算出，可手動改）
 * - 實際補助不會超過旅遊金額（超過即全額補助）
 */
export function computeSubsidy(i: SubsidyInput): SubsidyResult {
  const baseMonths = seniorityMonths(i.hireDate, i.referenceDate);
  let ftMonths = 0;
  let ptMonths = 0;
  if (i.category === "MIXED") {
    // 混合也能 ± 調整總年資；正職 / 工讀的拆分都以「調整後的總年資」為準
    const total = Math.max(0, baseMonths + i.adjustMonths);
    if (i.ftOverride !== null && i.ptOverride === null) {
      // 只指定正職月數：工讀 = 總年資 − 正職
      ftMonths = Math.max(0, i.ftOverride);
      ptMonths = Math.max(0, total - ftMonths);
    } else if (i.ptOverride !== null && i.ftOverride === null) {
      // 只指定工讀月數：正職 = 總年資 − 工讀
      ptMonths = Math.max(0, i.ptOverride);
      ftMonths = Math.max(0, total - ptMonths);
    } else if (i.ftOverride !== null && i.ptOverride !== null) {
      // 兩邊都手動指定：各用各的
      ftMonths = Math.max(0, i.ftOverride);
      ptMonths = Math.max(0, i.ptOverride);
    } else {
      // 自動：正職月數取自任職經歷段（不超過總年資）；工讀 = 總年資 − 正職，總年資永遠 = 正職 + 工讀
      const auto = splitSeniorityMonths(i.periods, i.hireDate, i.referenceDate);
      const hasPeriods = auto.fullTime + auto.partTime > 0;
      ftMonths = Math.min(total, hasPeriods ? auto.fullTime : total);
      ptMonths = total - ftMonths;
    }
  } else {
    const months = Math.max(0, baseMonths + i.adjustMonths);
    if (i.category === "PART_TIME") ptMonths = months;
    else ftMonths = months;
  }
  const bonus = ftMonths * i.rates.FULL_TIME + ptMonths * i.rates.PART_TIME;
  const subsidy = Math.min(bonus, Math.max(0, i.tripCost));
  return {
    baseMonths,
    ftMonths,
    ptMonths,
    months: ftMonths + ptMonths,
    bonus,
    subsidy,
    payable: Math.max(0, i.tripCost) - subsidy,
  };
}

/** 把自付金額平均分成 n 期（整數元）；餘數分攤在最前面幾期，加總一定等於總額。 */
export function splitInstallments(total: number, n: number): number[] {
  const count = Math.max(1, Math.trunc(n));
  const t = Math.max(0, Math.round(total));
  const base = Math.floor(t / count);
  const extra = t - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
}
