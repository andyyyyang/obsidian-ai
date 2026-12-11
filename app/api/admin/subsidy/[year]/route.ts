import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { subsidyApiUser } from "@/lib/subsidy-access";
import { logAudit, parseDateInput } from "@/lib/leave-actions";

export const dynamic = "force-dynamic";

const months = z.number().int().min(0).max(600).nullable();
const schema = z.object({
  referenceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tripCost: z.number().min(0).max(100_000_000),
  installmentCount: z.number().int().min(1).max(12).default(3),
  rates: z.object({
    FULL_TIME: z.number().min(0).max(10_000_000),
    PART_TIME: z.number().min(0).max(10_000_000),
  }),
  // 只送有任何設定的人；沒送的人視為全部預設
  entries: z
    .array(
      z.object({
        userId: z.string().min(1),
        adjustMonths: z.number().int().min(-600).max(600),
        category: z.enum(["FULL_TIME", "PART_TIME", "MIXED"]).nullable(),
        ftMonths: months,
        ptMonths: months,
        intent: z.enum(["YES", "NO"]).nullable(),
        payment: z.enum(["ONE_TIME", "INSTALLMENT"]).nullable(),
        installments: z.number().int().min(1).max(12).nullable().default(null),
        note: z.string().max(200).nullable(),
      }),
    )
    .max(1000),
});

/** 儲存某年度的資歷補助設定（基準日、三種類別的每月補助金額、每人類別 / 調整 / 備註）。僅 HR。 */
export async function PUT(req: Request, ctx: { params: Promise<{ year: string }> }) {
  const actorId = await subsidyApiUser();
  if (!actorId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const year = Number((await ctx.params).year);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return NextResponse.json({ error: "年度不正確" }, { status: 400 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "輸入格式有誤" }, { status: 400 });
  }
  const { referenceDate, tripCost, installmentCount, rates, entries } = parsed.data;
  const refDate = parseDateInput(referenceDate);
  if (isNaN(refDate.getTime())) return NextResponse.json({ error: "基準日格式有誤" }, { status: 400 });

  // 付費方式只在「參加」時有意義，統一在這裡正規化，避免存進互相矛盾的資料
  const normalized = entries.map((e) => ({
    ...e,
    payment: e.intent === "YES" ? e.payment : null,
  })).map((e) => ({ ...e, installments: e.payment === "INSTALLMENT" ? e.installments : null }));
  const kept = normalized.filter(
    (e) =>
      e.adjustMonths !== 0 ||
      e.category !== null ||
      e.ftMonths !== null ||
      e.ptMonths !== null ||
      e.intent !== null ||
      e.payment !== null ||
      e.installments !== null ||
      (e.note ?? "").trim() !== "",
  );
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
      update: { referenceDate: refDate, tripCost, installmentCount, rateFullTime: rates.FULL_TIME, ratePartTime: rates.PART_TIME },
      create: { year, referenceDate: refDate, tripCost, installmentCount, rateFullTime: rates.FULL_TIME, ratePartTime: rates.PART_TIME },
    });
    await tx.seniorityBonusEntry.deleteMany({ where: { planId: plan.id } });
    if (kept.length > 0) {
      await tx.seniorityBonusEntry.createMany({
        data: kept.map((e) => ({
          planId: plan.id,
          userId: e.userId,
          adjustMonths: e.adjustMonths,
          category: e.category,
          ftMonths: e.ftMonths,
          ptMonths: e.ptMonths,
          intent: e.intent,
          payment: e.payment,
          installments: e.installments,
          note: (e.note ?? "").trim() || null,
        })),
      });
    }
  });

  await logAudit(actorId, "SUBSIDY_SAVED", "SeniorityBonusPlan", String(year), {
    referenceDate,
    tripCost,
    rates,
    entries: kept.length,
  });
  return NextResponse.json({ ok: true });
}
