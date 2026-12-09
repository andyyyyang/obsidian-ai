import { cache } from "react";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { getIronSession, type SessionOptions } from "iron-session";
import type { Role } from "@prisma/client";

export type SessionData = {
  userId?: string;
  role?: Role;
  name?: string;
};

const sessionOptions: SessionOptions = {
  password: process.env.SESSION_SECRET as string,
  cookieName: "leave_session",
  cookieOptions: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8, // 8 hours
  },
};

type SessionUser = { role: Role; name: string } | null;

/**
 * 每個伺服器實例的短暫快取（5 秒）：同一個人連續操作時不必每個請求都多查一次資料庫。
 * 在這個實例上改帳號（離職 / 改角色 / 刪除）會立刻清掉對應項目；其他實例最多 5 秒內跟上。
 */
const USER_CACHE_MS = 5_000;
const USER_CACHE_MAX = 500;
const userCache = new Map<string, { user: SessionUser; at: number }>();

export function invalidateSessionUser(userId: string) {
  userCache.delete(userId);
}

async function lookupUser(userId: string): Promise<SessionUser> {
  const hit = userCache.get(userId);
  if (hit && Date.now() - hit.at < USER_CACHE_MS) return hit.user;

  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { active: true, role: true, name: true },
  });
  const user: SessionUser = row && row.active ? { role: row.role, name: row.name } : null;

  if (userCache.size >= USER_CACHE_MAX) userCache.clear();
  userCache.set(userId, { user, at: Date.now() });
  return user;
}

/**
 * 取得目前登入者。cookie 只證明「這個人登入過」，身分與權限以資料庫為準：
 * - 帳號被停用 / 離職 / 刪除 → 視為未登入（不必等 cookie 過期）
 * - 角色被調整 → 反映新角色
 * 同一個 request 內用 React cache 去重；跨請求用上面的 5 秒實例快取。
 */
export const getSession = cache(async () => {
  const cookieStore = await cookies();
  const session = await getIronSession<SessionData>(cookieStore, sessionOptions);
  if (!session.userId) return session;

  const user = await lookupUser(session.userId);
  if (!user) {
    // 只在記憶體清掉身分（Server Component 不能改 cookie）；cookie 殘留無害，下次登入會被覆蓋
    session.userId = undefined;
    session.role = undefined;
    session.name = undefined;
    return session;
  }
  session.role = user.role;
  session.name = user.name;
  return session;
});

export async function requireUser() {
  const session = await getSession();
  if (!session.userId) {
    throw new Response("Unauthorized", { status: 401 });
  }
  return session;
}

export async function requireRole(...roles: Role[]) {
  const session = await requireUser();
  if (!session.role || !roles.includes(session.role)) {
    throw new Response("Forbidden", { status: 403 });
  }
  return session;
}
