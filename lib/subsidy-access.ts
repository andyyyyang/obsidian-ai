import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";

/**
 * 「資歷補助」的專屬權限，比 HR 角色更嚴格：只有被指定的帳號能看 / 改。
 * - 預設沒有任何人有權限（unclaimed）；第一位 HR 輸入密碼確認後，成為唯一可檢視者。
 * - 有權限的人可以增減其他 HR 的權限，但至少要保留一位。
 * 沒有權限的人看不到導覽、開網址是 404、API 回 403。
 */
const CACHE_MS = 5_000;
let holders: { ids: Set<string>; at: number } | null = null;

export function invalidateSubsidyAccess() {
  holders = null;
}

async function loadHolders(): Promise<Set<string>> {
  if (holders && Date.now() - holders.at < CACHE_MS) return holders.ids;
  const rows = await prisma.user.findMany({
    where: { subsidyAccess: true, active: true, role: "ADMIN" },
    select: { id: true },
  });
  holders = { ids: new Set(rows.map((r) => r.id)), at: Date.now() };
  return holders.ids;
}

export type SubsidyAccess = { allowed: boolean; unclaimed: boolean };

export async function getSubsidyAccess(userId: string): Promise<SubsidyAccess> {
  const ids = await loadHolders();
  return { allowed: ids.has(userId), unclaimed: ids.size === 0 };
}

/**
 * 頁面用：回傳 "ok"（有權限）或 "claim"（尚未有人設定，只有 HR 可以來認領）。
 * 其餘一律 404，不透露這一頁存在。必須在任何資料查詢之前呼叫。
 */
export async function requireSubsidyPage(): Promise<{ userId: string; mode: "ok" | "claim" }> {
  const session = await getSession();
  if (!session.userId || session.role !== "ADMIN") notFound();
  const access = await getSubsidyAccess(session.userId);
  if (access.allowed) return { userId: session.userId, mode: "ok" };
  if (access.unclaimed) return { userId: session.userId, mode: "claim" };
  notFound();
}

/** API 用：回傳 userId，或 null（呼叫端回 403） */
export async function subsidyApiUser(): Promise<string | null> {
  const session = await getSession();
  if (!session.userId || session.role !== "ADMIN") return null;
  const access = await getSubsidyAccess(session.userId);
  return access.allowed ? session.userId : null;
}
