import { format } from "date-fns";
import { prisma } from "@/lib/prisma";
import { requireAdminPage } from "@/lib/guards";
import { PageHeader } from "@/components/page-header";
import { autoSubsidyCategory } from "@/lib/seniority";
import { SubsidyClient } from "./subsidy-client";

export const dynamic = "force-dynamic";

// 沒有存過的年度，正職 / 工讀先用 500（與現行補助表一致），旅遊金額先空白，HR 自行輸入
const DEFAULT_RATE = 500;

export default async function SubsidyPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  await requireAdminPage();
  const thisYear = new Date().getFullYear();
  const requested = Number((await searchParams).year);
  const year = Number.isInteger(requested) && requested >= 2000 && requested <= 2100 ? requested : thisYear;

  const [plan, users] = await Promise.all([
    prisma.seniorityBonusPlan.findUnique({ where: { year }, include: { entries: true } }),
    prisma.user.findMany({
      where: { archivedAt: null },
      orderBy: { employeeNo: "asc" },
      select: {
        id: true,
        employeeNo: true,
        name: true,
        hireDate: true,
        active: true,
        employmentType: true,
        employmentPeriods: { select: { type: true, startDate: true, endDate: true }, orderBy: { startDate: "asc" } },
      },
    }),
  ]);

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader
        title="資歷補助"
        subtitle="依到職日計算年資，補助獎金 = 年資月數 × 每月補助金額（混合者正職、工讀月數分別計算）；再依旅遊金額算出補貼後自付。僅 HR 可見，可輸出成圖片或列印。"
        back={{ href: "/manage", label: "回員工總覽" }}
      />
      <SubsidyClient
        key={year}
        year={year}
        yearOptions={[thisYear - 2, thisYear - 1, thisYear, thisYear + 1]}
        initial={{
          referenceDate: plan ? format(plan.referenceDate, "yyyy-MM-dd") : `${year}-01-01`,
          tripCost: plan?.tripCost ?? 0,
          rates: {
            FULL_TIME: plan?.rateFullTime ?? DEFAULT_RATE,
            PART_TIME: plan?.ratePartTime ?? DEFAULT_RATE,
          },
          saved: !!plan,
        }}
        people={users.map((u) => ({
          id: u.id,
          name: u.name,
          employeeNo: u.employeeNo,
          hireDate: format(u.hireDate, "yyyy-MM-dd"),
          active: u.active,
          autoCategory: autoSubsidyCategory(u.employmentType, u.employmentPeriods.map((p) => p.type)),
          periods: u.employmentPeriods.map((p) => ({
            type: p.type,
            startDate: format(p.startDate, "yyyy-MM-dd"),
            endDate: p.endDate ? format(p.endDate, "yyyy-MM-dd") : null,
          })),
        }))}
        entries={(plan?.entries ?? []).map((e) => ({
          userId: e.userId,
          adjustMonths: e.adjustMonths,
          category: e.category,
          ftMonths: e.ftMonths,
          ptMonths: e.ptMonths,
          intent: e.intent,
          payment: e.payment,
          note: e.note ?? "",
        }))}
      />
    </main>
  );
}
