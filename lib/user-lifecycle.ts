import type { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * 員工生命週期（在職 / 離職 / 歸檔 / 刪除）與權限變更的唯一規則來源。
 * 所有會讓一個帳號失去存取權或降低權限的操作（PATCH、離職、刪除）都必須先過 guardLifecycle，
 * 規則才不會散落在各支路由裡各寫各的。
 */
export type LifecycleChange = {
  /** 設為在職 / 離職 */
  active?: boolean;
  /** 變更角色 */
  role?: Role;
  /** 永久刪除 */
  remove?: boolean;
};

/** 回傳拒絕原因；null 表示允許 */
export async function guardLifecycle(
  actorId: string,
  targetId: string,
  change: LifecycleChange,
): Promise<string | null> {
  const target = await prisma.user.findUnique({
    where: { id: targetId },
    select: { role: true, active: true, subsidyAccess: true },
  });
  if (!target) return "員工不存在";

  const losesAccess = change.remove === true || change.active === false;
  const demotes = change.role !== undefined && change.role !== "ADMIN" && target.role === "ADMIN";

  // 操作者本身一定是在職的 HR（session 以資料庫驗證）；不准對自己停用 / 刪除 / 降權，
  // 這同時保證系統永遠至少有一位在職 HR，不需要另外計算「最後一位」。
  if (targetId === actorId && (losesAccess || demotes)) {
    return "不能對自己執行這個操作（停用、刪除或降低自己的權限）";
  }

  // 資歷補助的唯一檢視者不能被停用 / 刪除 / 降權，否則鎖會被釋放、變成任何 HR 都能重新認領
  if (target.subsidyAccess && (losesAccess || demotes)) {
    const otherHolders = await prisma.user.count({
      where: { subsidyAccess: true, active: true, role: "ADMIN", id: { not: targetId } },
    });
    if (otherHolders === 0) {
      return "此帳號是「資歷補助」唯一的檢視者，請先到資歷補助頁指定另一位，再執行這個操作";
    }
  }

  return null;
}

/**
 * 在職狀態的資料更新。恢復在職一定同時解除歸檔，
 * 這樣「在職但已歸檔」這種不成立的狀態在資料層就不會出現。
 */
export function activePatch(active: boolean): { active: boolean; archivedAt?: null } {
  return active ? { active: true, archivedAt: null } : { active: false };
}
