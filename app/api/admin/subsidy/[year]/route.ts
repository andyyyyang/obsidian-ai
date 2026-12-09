import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { logAudit, parseDateInput } from "@/lib/leave-actions";

export const dynamic = "force-dynamic";

const schema = z.object({
  referenceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  rates: z.object({
    FULL_TIME: z.number().min(0).max(10_000_000),
    PART_TIME: z.number().min(0).max(10_000_000),
    MIXED: z.number().min(0).max(10_000_000),
  }),
  // 只送有調整或備註的人；沒送的人視為「無調整、無備註」
  entries: z
    .array(
      z.object({
        userId: z.string().min(1),
        adjustMonths: z.number().int().min(-600).max(600),
        category: z.enum(["FULL_TIME", "PART_TIME", "MIXED"]).nullable(),
        note: z.string().max(200).nullable(),
      }),
    )
    .max(1000),
});

/** 儲存某年度的資歷補助設定（基準日、三種類別的每月補助金額、每人類別 / 調整 / 備註）。僅 HR。 */
export async function PUT(req: Request, ctx: { params: Promise<{ year: string }> }) {
  const session = await getSession();
  if (!session.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const year = Number((await ctx.params).year);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return NextResponse.json({ error: "年度不正確" }, { status: 400 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "輸入格式有誤" }, { status: 400 });
  }
  const { referenceDate, rates, entries } = parsed.data;
  const refDate = parseDateInput(referenceDate);
  if (isNaN(refDate.getTime())) return NextResponse.json({ error: "基準日格式有誤" }, { status: 400 });

  const kept = entries.filter((e) => e.adjustMonths !== 0 || e.category !== null || (e.note ?? "").trim() !== "");
  const users = await prisma.user.findMany({
    where: { id: { in: kept.map((e) => e.userId) } },
    select: { id: true },
  });
  if (users.length !== new Set(kept.map((e) => e.userId)).size) {
    return NextResponse.json({ error: "包含不存在的員工" }, { status: 400 });
  }

  await prisma.$transaction(async (tx) => {
    const plan = await tx.seniorityBonusPlan.upsert({
      where: { year },
      update: { referenceDate: refDate, rateFullTime: rates.FULL_TIME, ratePartTime: rates.PART_TIME, rateMixed: rates.MIXED },
      create: { year, referenceDate: refDate, rateFullTime: rates.FULL_TIME, ratePartTime: rates.PART_TIME, rateMixed: rates.MIXED },
    });
    await tx.seniorityBonusEntry.deleteMany({ where: { planId: plan.id } });
    if (kept.length > 0) {
      await tx.seniorityBonusEntry.createMany({
        data: kept.map((e) => ({
          planId: plan.id,
          userId: e.userId,
          adjustMonths: e.adjustMonths,
          category: e.category,
          note: (e.note ?? "").trim() || null,
        })),
      });
    }
  });

  await logAudit(session.userId, "SUBSIDY_SAVED", "SeniorityBonusPlan", String(year), {
    referenceDate,
    rates,
    entries: kept.length,
  });
  return NextResponse.json({ ok: true });
}
