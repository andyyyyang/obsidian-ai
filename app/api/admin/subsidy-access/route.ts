import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/leave-actions";
import { invalidateSubsidyAccess, subsidyApiUser } from "@/lib/subsidy-access";

export const dynamic = "force-dynamic";

const schema = z.object({ userId: z.string().min(1), allowed: z.boolean() });

/** 增減可查看資歷補助的 HR。只有目前有權限的人可以操作，且至少要保留一位。 */
export async function POST(req: Request) {
  const actorId = await subsidyApiUser();
  if (!actorId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "輸入格式有誤" }, { status: 400 });
  const { userId, allowed } = parsed.data;

  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, role: true, active: true },
  });
  if (!target) return NextResponse.json({ error: "員工不存在" }, { status: 404 });

  if (allowed) {
    if (target.role !== "ADMIN" || !target.active) {
      return NextResponse.json({ error: "只能授權給在職的 HR / Admin" }, { status: 400 });
    }
  } else {
    const others = await prisma.user.count({
      where: { subsidyAccess: true, active: true, role: "ADMIN", id: { not: userId } },
    });
    if (others === 0) {
      return NextResponse.json({ error: "至少要保留一位可以查看資歷補助的人" }, { status: 400 });
    }
  }

  await prisma.user.update({ where: { id: userId }, data: { subsidyAccess: allowed } });
  invalidateSubsidyAccess();
  await logAudit(actorId, allowed ? "SUBSIDY_ACCESS_GRANTED" : "SUBSIDY_ACCESS_REVOKED", "User", userId, { name: target.name });
  return NextResponse.json({ ok: true });
}
