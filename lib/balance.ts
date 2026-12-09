import { loadStandings, type BalanceSummary } from "@/lib/standings";

export type { BalanceSummary };

/** 多位員工於基準日所在週期的特休餘額（計算集中在 lib/standings.ts） */
export async function getBalances(
  userIds: string[],
  asOf: Date = new Date(),
): Promise<Map<string, BalanceSummary>> {
  const standings = await loadStandings(userIds, asOf);
  return new Map(Array.from(standings, ([id, s]) => [id, s.balance]));
}

/** 單一員工於指定基準日所在週期的特休餘額 */
export async function getBalance(userId: string, asOf: Date = new Date()): Promise<BalanceSummary> {
  const standings = await loadStandings([userId], asOf);
  return standings.get(userId)!.balance;
}
