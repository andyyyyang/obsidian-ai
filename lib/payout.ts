import { prisma } from "@/lib/prisma";
import { computeStandings, standingSelect, type PendingPayout } from "@/lib/standings";

export type { PendingPayout };

/**
 * 所有「上一個週期已結束、尚未結算、且仍有剩餘未休」的在職員工。
 * 計算集中在 lib/standings.ts（與餘額共用同一批資料）。
 */
export async function findPendingPayouts(asOf: Date = new Date()): Promise<PendingPayout[]> {
  const users = await prisma.user.findMany({ where: { active: true }, select: standingSelect });
  const standings = await computeStandings(users, asOf);
  return users.flatMap((u) => standings.get(u.id)?.payout ?? []);
}
