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

/**
 * 取得目前登入者。cookie 只證明「這個人登入過」，身分與權限一律以資料庫為準：
 * - 帳號被停用 / 離職 / 刪除 → 視為未登入（立即失效，不必等 cookie 過期）
 * - 角色被調整 → 立即反映
 * 同一個 request 內用 React cache 去重，只多一次主鍵查詢。
 */
export const getSession = cache(async () => {
  const cookieStore = await cookies();
  const session = await getIronSession<SessionData>(cookieStore, sessionOptions);
  if (!session.userId) return session;

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { active: true, role: true, name: true },
  });
  if (!user || !user.active) {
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
