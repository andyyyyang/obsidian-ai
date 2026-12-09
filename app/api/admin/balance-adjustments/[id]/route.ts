import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { logAudit } from "@/lib/leave-actions";

export const dynamic = "force-dynamic";

/** 刪除一筆餘額調整（HR 登錯時用）；會寫稽核紀錄保留被刪內容 */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await ctx.params;
  const adj = await prisma.balanceAdjustment.findUnique({ where: { id } });
  if (!adj) return NextResponse.json({ error: "找不到這筆調整" }, { status: 404 });

  await prisma.balanceAdjustment.delete({ where: { id } });
  await logAudit(session.userId, "BALANCE_ADJUSTMENT_DELETED", "User", adj.userId, {
    days: adj.days,
    reason: adj.reason,
    anniversaryYearStart: adj.anniversaryYearStart.toISOString(),
  });

  return NextResponse.json({ ok: true });
}
