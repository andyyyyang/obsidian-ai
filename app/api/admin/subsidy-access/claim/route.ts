import { NextResponse } from "next/server";
import { z } from "zod";
import * as bcrypt from "@node-rs/bcrypt";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { logAudit } from "@/lib/leave-actions";
import { checkLoginRateLimit } from "@/lib/rate-limit";
import { invalidateSubsidyAccess } from "@/lib/subsidy-access";

export const dynamic = "force-dynamic";

const schema = z.object({ password: z.string().min(1).max(200) });

/**
 * 認領資歷補助：目前還沒有任何人有權限時，第一位 HR 輸入自己的密碼確認，
 * 就成為唯一可檢視者。已有人認領則一律拒絕（同時兩人認領，只有一人會成功）。
 */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const limit = checkLoginRateLimit(`subsidy-claim:${session.userId}`);
  if (!limit.ok) {
    return NextResponse.json({ error: `嘗試過於頻繁，請於 ${limit.retryAfterSec} 秒後再試` }, { status: 429 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "請輸入密碼" }, { status: 400 });

  const me = await prisma.user.findUnique({ where: { id: session.userId }, select: { passwordHash: true } });
  if (!me || !(await bcrypt.compare(parsed.data.password, me.passwordHash))) {
    return NextResponse.json({ error: "密碼不正確" }, { status: 403 });
  }

  try {
    await prisma.$transaction(
      async (tx) => {
        const existing = await tx.user.count({ where: { subsidyAccess: true, active: true, role: "ADMIN" } });
        if (existing > 0) throw new Error("CLAIMED");
        await tx.user.update({ where: { id: session.userId! }, data: { subsidyAccess: true } });
      },
      { isolationLevel: "Serializable" },
    );
  } catch (e) {
    // 已有人認領，或與另一個認領同時發生而被序列化機制擋下
    if (e instanceof Error && e.message === "CLAIMED") {
      return NextResponse.json({ error: "資歷補助已經有人設定了" }, { status: 409 });
    }
    return NextResponse.json({ error: "認領失敗，請重試" }, { status: 409 });
  }

  invalidateSubsidyAccess();
  await logAudit(session.userId, "SUBSIDY_ACCESS_CLAIMED", "User", session.userId);
  return NextResponse.json({ ok: true });
}
