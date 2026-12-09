import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";

/**
 * 頁面層級的權限檢查。必須在頁面（page）自己呼叫，不能只靠 layout 的 redirect：
 * Next 會讓 layout 與 page 平行渲染，只靠 layout 擋人時，page 的查詢與資料
 * 仍可能先被串流給沒有權限的人。所有讀取敏感資料的頁面，第一行就呼叫它。
 */
export async function requireAdminPage() {
  const session = await getSession();
  if (!session.userId) redirect("/login");
  if (session.role !== "ADMIN") redirect("/");
  return { ...session, userId: session.userId, role: session.role };
}

/** 主管或 HR */
export async function requireStaffPage() {
  const session = await getSession();
  if (!session.userId) redirect("/login");
  if (session.role !== "MANAGER" && session.role !== "ADMIN") redirect("/");
  return { ...session, userId: session.userId, role: session.role };
}
