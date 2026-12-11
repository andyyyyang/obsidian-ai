/**
 * 一次性資料遷移（可重複執行）：User.annualLeaveEnabled（儲存的衍生布林）→ User.annualLeaveOverride（三態）。
 * 在 `prisma db push` 之前執行，確保舊欄位被移除前，每個人目前「是否享有特休」的結果被保留：
 *   - 舊值 = 雇用類型預設（正職享有、其他不享有）→ NULL（之後跟著雇用類型走）
 *   - 舊值與預設不同 → 保留為 HR 的手動例外（true / false）
 * 全新資料庫（沒有舊欄位）直接略過。
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const cols = await prisma.$queryRawUnsafe<{ column_name: string }[]>(
    `SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'User' AND column_name IN ('annualLeaveEnabled','annualLeaveOverride')`,
  );
  const has = new Set(cols.map((c) => c.column_name));
  if (!has.has("annualLeaveEnabled")) {
    console.log("[migrate-eligibility] 無舊欄位，略過");
    return;
  }
  if (!has.has("annualLeaveOverride")) {
    await prisma.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN "annualLeaveOverride" BOOLEAN`);
  }
  const n = await prisma.$executeRawUnsafe(
    `UPDATE "User" SET "annualLeaveOverride" = CASE WHEN "annualLeaveEnabled" = ("employmentType"::text = 'FULL_TIME') THEN NULL ELSE "annualLeaveEnabled" END`,
  );
  console.log(`[migrate-eligibility] 已轉換 ${n} 筆`);
}

main()
  .catch((e) => {
    console.error("[migrate-eligibility] 失敗", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
