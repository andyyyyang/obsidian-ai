"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Eye, Image as ImageIcon, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogHeader } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import {
  SUBSIDY_CATEGORY_LABEL,
  SUBSIDY_INTENT_LABEL,
  SUBSIDY_PAYMENT_LABEL,
  computeSubsidy,
  splitInstallments,
  formatSeniority,
  splitSeniorityMonths,
  type SubsidyCategory,
  type SubsidyIntent,
  type SubsidyPayment,
  type SubsidyPeriod,
} from "@/lib/seniority";
import { canvasToBlob, printImage, renderTable, type TableSpec } from "@/lib/subsidy-image";

type Person = {
  id: string;
  name: string;
  employeeNo: string;
  hireDate: string;
  active: boolean;
  autoCategory: SubsidyCategory;
  periods: SubsidyPeriod[];
};
type Entry = {
  userId: string;
  adjustMonths: number;
  category: SubsidyCategory | null;
  ftMonths: number | null;
  ptMonths: number | null;
  intent: SubsidyIntent | null;
  payment: SubsidyPayment | null;
  installments: number | null;
  note: string;
};

const CATEGORIES: SubsidyCategory[] = ["FULL_TIME", "PART_TIME", "MIXED"];
const money = (n: number) => Math.round(n).toLocaleString("en-US");
const toInt = (s: string | undefined) => (s === undefined || s.trim() === "" ? null : Math.trunc(Number(s)) || 0);

export function SubsidyClient({
  year,
  yearOptions,
  initial,
  people,
  entries,
}: {
  year: number;
  yearOptions: number[];
  initial: { referenceDate: string; tripCost: number; installmentCount: number; rates: { FULL_TIME: number; PART_TIME: number }; saved: boolean };
  people: Person[];
  entries: Entry[];
}) {
  const router = useRouter();
  const initMap = <T,>(pick: (e: Entry) => T | null | undefined | "") =>
    Object.fromEntries(
      entries.flatMap((e) => {
        const v = pick(e);
        return v === null || v === undefined || v === "" ? [] : [[e.userId, v]];
      }),
    ) as Record<string, T>;

  const [referenceDate, setReferenceDate] = useState(initial.referenceDate);
  const [rates, setRates] = useState({ FULL_TIME: String(initial.rates.FULL_TIME), PART_TIME: String(initial.rates.PART_TIME) });
  const [tripCost, setTripCost] = useState(initial.tripCost ? String(initial.tripCost) : "");
  const [instCount, setInstCount] = useState(String(initial.installmentCount));
  const [insts, setInsts] = useState<Record<string, string>>(() => Object.fromEntries(entries.filter((e) => e.installments !== null).map((e) => [e.userId, String(e.installments)])));
  const [includeResigned, setIncludeResigned] = useState(false);
  const [adjust, setAdjust] = useState<Record<string, string>>(() =>
    Object.fromEntries(entries.filter((e) => e.adjustMonths !== 0).map((e) => [e.userId, String(e.adjustMonths)])),
  );
  const [override, setOverride] = useState<Record<string, SubsidyCategory | "">>(() => initMap((e) => e.category));
  const [ft, setFt] = useState<Record<string, string>>(() => Object.fromEntries(entries.filter((e) => e.ftMonths !== null).map((e) => [e.userId, String(e.ftMonths)])));
  const [pt, setPt] = useState<Record<string, string>>(() => Object.fromEntries(entries.filter((e) => e.ptMonths !== null).map((e) => [e.userId, String(e.ptMonths)])));
  const [intent, setIntent] = useState<Record<string, SubsidyIntent | "">>(() => initMap((e) => e.intent));
  const [payment, setPayment] = useState<Record<string, SubsidyPayment | "">>(() => initMap((e) => e.payment));
  const [notes, setNotes] = useState<Record<string, string>>(() => Object.fromEntries(entries.filter((e) => e.note).map((e) => [e.userId, e.note])));
  const [output, setOutput] = useState<"subsidy" | "intent" | "paid" | "installment">("subsidy");
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  const rateNum = { FULL_TIME: Number(rates.FULL_TIME) || 0, PART_TIME: Number(rates.PART_TIME) || 0 };
  const trip = Math.max(0, Number(tripCost) || 0);
  const defaultInst = Math.min(12, Math.max(1, Math.trunc(Number(instCount)) || 3));
  const instOf = (id: string) => Math.min(12, Math.max(1, toInt(insts[id]) ?? defaultInst));
  const refDate = useMemo(() => new Date(`${referenceDate}T00:00:00`), [referenceDate]);
  const validRef = !isNaN(refDate.getTime());

  const rows = useMemo(
    () =>
      people
        .filter((p) => p.active || includeResigned)
        .map((p) => {
          const category = override[p.id] || p.autoCategory;
          const hire = new Date(`${p.hireDate}T00:00:00`);
          const calc = computeSubsidy({
            category,
            hireDate: validRef ? hire : refDate,
            referenceDate: validRef ? refDate : hire,
            periods: p.periods,
            adjustMonths: Math.trunc(Number(adjust[p.id]) || 0),
            ftOverride: toInt(ft[p.id]),
            ptOverride: toInt(pt[p.id]),
            rates: rateNum,
            tripCost: trip,
          });
          const auto = validRef ? splitSeniorityMonths(p.periods, hire, refDate) : { fullTime: 0, partTime: 0 };
          return { p, category, calc, auto, seniorityText: formatSeniority(calc.baseMonths) };
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [people, includeResigned, override, adjust, ft, pt, rates, tripCost, validRef, refDate],
  );
  const totals = rows.reduce(
    (t, r) => ({ bonus: t.bonus + r.calc.bonus, subsidy: t.subsidy + r.calc.subsidy, payable: t.payable + r.calc.payable }),
    { bonus: 0, subsidy: 0, payable: 0 },
  );

  async function save() {
    if (!validRef) return toast.error("請填寫正確的計算基準日");
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/subsidy/${year}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referenceDate,
          tripCost: trip,
          installmentCount: defaultInst,
          rates: rateNum,
          entries: people.map((p) => {
            const category = override[p.id] || null;
            const effective = category ?? p.autoCategory;
            const isMixed = effective === "MIXED";
            return {
              userId: p.id,
              adjustMonths: isMixed ? 0 : Math.trunc(Number(adjust[p.id]) || 0),
              category,
              ftMonths: isMixed ? toInt(ft[p.id]) : null,
              ptMonths: isMixed ? toInt(pt[p.id]) : null,
              intent: intent[p.id] || null,
              payment: intent[p.id] === "YES" ? payment[p.id] || null : null,
              installments: intent[p.id] === "YES" && payment[p.id] === "INSTALLMENT" ? toInt(insts[p.id]) : null,
              note: (notes[p.id] ?? "").trim() || null,
            };
          }),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return toast.error(data.error ?? "儲存失敗");
      toast.success(`已儲存 ${year} 年度資歷補助`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  // ── 圖片內容（預覽 / 下載 / 列印共用）
  const monthsText = (r: (typeof rows)[number]) =>
    r.category === "MIXED"
      ? `正 ${r.calc.ftMonths} + 工 ${r.calc.ptMonths}`
      : r.calc.months !== r.calc.baseMonths
        ? `${r.calc.months}（${r.calc.months - r.calc.baseMonths > 0 ? "+" : ""}${r.calc.months - r.calc.baseMonths}）`
        : String(r.calc.months);
  const rateText = (r: (typeof rows)[number]) =>
    r.category === "MIXED" ? `${money(rateNum.FULL_TIME)} / ${money(rateNum.PART_TIME)}` : money(rateNum[r.category === "PART_TIME" ? "PART_TIME" : "FULL_TIME"]);
  const dotted = (d: string) => d.replaceAll("-", ".");

  const titleOf = () =>
    ({ subsidy: `${year} 年度資歷補助`, intent: `${year} 年度旅遊意願表`, paid: `${year} 年度旅遊費用｜一次付清表`, installment: `${year} 年度旅遊費用｜分期付款表` })[output];

  function buildSpec(): TableSpec {
    if (output === "paid") {
      const list = rows.filter((r) => intent[r.p.id] === "YES" && payment[r.p.id] === "ONE_TIME");
      return {
        title: titleOf(),
        subtitle: `選擇一次付清者　·　共 ${list.length} 人　·　應收合計 ${money(list.reduce((t, r) => t + r.calc.payable, 0))}　·　付款後請勾選「已付清」並填寫日期`,
        columns: [
          { title: "姓名", width: 140 },
          { title: "旅遊金額", width: 120 },
          { title: "公司補助", width: 120 },
          { title: "應付金額", width: 130 },
          { title: "已付清", width: 130 },
          { title: "付款日期", width: 190 },
          { title: "收款簽名", width: 240 },
        ],
        boldColumns: [0, 3],
        rowHeight: 60,
        rows: list.map((r) => ({
          muted: !r.p.active,
          cells: [r.p.active ? r.p.name : `${r.p.name}（離職）`, trip ? money(trip) : "—", trip ? money(r.calc.subsidy) : "—", trip ? money(r.calc.payable) : "—", { boxes: [{ label: "已付清", checked: false }] }, "", ""],
        })),
        total: ["合計", "", "", money(list.reduce((t, r) => t + r.calc.payable, 0)), "", "", ""],
      };
    }
    if (output === "installment") {
      const list = rows.filter((r) => intent[r.p.id] === "YES" && payment[r.p.id] === "INSTALLMENT");
      const maxN = Math.max(1, ...list.map((r) => instOf(r.p.id)));
      const plans = list.map((r) => splitInstallments(r.calc.payable, instOf(r.p.id)));
      return {
        title: titleOf(),
        subtitle: `選擇分期者　·　共 ${list.length} 人　·　每月一期，餘數分攤在前面幾期　·　每期繳款後請勾選`,
        columns: [
          { title: "姓名", width: 130 },
          { title: "應付總額", width: 120 },
          { title: "期數", width: 70 },
          ...Array.from({ length: maxN }, (_, i) => ({ title: `第 ${i + 1} 期`, width: 125 })),
        ],
        boldColumns: [0, 1],
        rowHeight: 60,
        rows: list.map((r, idx) => ({
          muted: !r.p.active,
          cells: [
            r.p.active ? r.p.name : `${r.p.name}（離職）`,
            trip ? money(r.calc.payable) : "—",
            String(plans[idx].length),
            ...Array.from({ length: maxN }, (_, i) => (i < plans[idx].length ? { boxes: [{ label: money(plans[idx][i]), checked: false }] } : "")),
          ],
        })),
        total: ["合計", money(list.reduce((t, r) => t + r.calc.payable, 0)), "", ...Array.from({ length: maxN }, (_, i) => money(plans.reduce((t, p) => t + (p[i] ?? 0), 0)))],
      };
    }
    if (output === "intent") {
      return {
        title: titleOf(),
        subtitle: `旅遊金額 ${trip ? money(trip) : "—"}　·　請勾選是否參加；確定參加者請選擇付費方式（一次付清或分期）並簽名`,
        columns: [
          { title: "姓名", width: 130 },
          { title: "旅遊金額", width: 110 },
          { title: "公司補助", width: 110 },
          { title: "自付金額", width: 120 },
          { title: "是否參加", width: 240 },
          { title: "付費方式", width: 280 },
          { title: "簽名", width: 230 },
        ],
        boldColumns: [0, 3],
        rowHeight: 64,
        rows: rows.map((r) => ({
          muted: !r.p.active,
          cells: [
            r.p.active ? r.p.name : `${r.p.name}（離職）`,
            trip ? money(trip) : "—",
            trip ? money(r.calc.subsidy) : "—",
            trip ? money(r.calc.payable) : "—",
            { boxes: [{ label: SUBSIDY_INTENT_LABEL.YES, checked: intent[r.p.id] === "YES" }, { label: SUBSIDY_INTENT_LABEL.NO, checked: intent[r.p.id] === "NO" }] },
            { boxes: [{ label: SUBSIDY_PAYMENT_LABEL.ONE_TIME, checked: intent[r.p.id] === "YES" && payment[r.p.id] === "ONE_TIME" }, { label: SUBSIDY_PAYMENT_LABEL.INSTALLMENT, checked: intent[r.p.id] === "YES" && payment[r.p.id] === "INSTALLMENT" }] },
            "",
          ],
        })),
      };
    }
    return {
      title: `${year} 年度資歷補助`,
      subtitle: `年資以 ${dotted(referenceDate)} 計算　·　每月補助 正職 ${money(rateNum.FULL_TIME)}　工讀 ${money(rateNum.PART_TIME)}（混合者正職、工讀月數分別計算）　·　旅遊金額 ${trip ? money(trip) : "—"}`,
      columns: [
        { title: "姓名", width: 120 },
        { title: "類別", width: 80 },
        { title: "到職日", width: 125 },
        { title: "年資總計", width: 135 },
        { title: "計算月數", width: 125 },
        { title: "每月補助", width: 105 },
        { title: "補助獎金", width: 115 },
        { title: "實際補助", width: 115 },
        { title: "補貼後自付", width: 125 },
        { title: "備註", width: 200 },
      ],
      boldColumns: [0, 6, 8],
      rows: rows.map((r) => ({
        muted: !r.p.active,
        cells: [
          r.p.active ? r.p.name : `${r.p.name}（離職）`,
          SUBSIDY_CATEGORY_LABEL[r.category],
          dotted(r.p.hireDate),
          r.seniorityText,
          monthsText(r),
          rateText(r),
          money(r.calc.bonus),
          trip ? money(r.calc.subsidy) : "—",
          trip ? (r.calc.payable === 0 ? "全額補助" : money(r.calc.payable)) : "—",
          notes[r.p.id] ?? "",
        ],
      })),
      total: ["合計", "", "", "", "", "", money(totals.bonus), trip ? money(totals.subsidy) : "", trip ? money(totals.payable) : "", ""],
    };
  }
  const canvas = () => renderTable(buildSpec());
  const filename = `${{ subsidy: "seniority-subsidy", intent: "trip-intent", paid: "trip-paid", installment: "trip-installment" }[output]}-${year}.png`;

  async function download() {
    if (!validRef) return toast.error("請填寫正確的計算基準日");
    const blob = await canvasToBlob(canvas());
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename; // 檔名用 ASCII：部分瀏覽器遇到中文檔名會丟掉整個名稱
    document.body.appendChild(a); // iOS Safari 需要連結在文件中才會觸發下載
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
    <div className="space-y-5">
      <div className="glass-strong rounded-3xl p-5 sm:p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="年度">
            <select value={year} onChange={(e) => router.push(`/admin/subsidy?year=${e.target.value}`)} className="input">
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y} 年
                </option>
              ))}
            </select>
          </Field>
          <Field label="年資計算基準日">
            <input type="date" value={referenceDate} onChange={(e) => setReferenceDate(e.target.value)} className="input" />
          </Field>
          <div className="flex items-end">
            <label className="flex items-center gap-2 pb-2.5 text-sm">
              <input type="checkbox" checked={includeResigned} onChange={(e) => setIncludeResigned(e.target.checked)} className="h-4 w-4 rounded" />
              包含已離職員工
            </label>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="正職：每月補助金額（元）">
            <input type="number" inputMode="decimal" min={0} value={rates.FULL_TIME} onChange={(e) => setRates((r) => ({ ...r, FULL_TIME: e.target.value }))} aria-label="正職每月補助金額" className="input" />
          </Field>
          <Field label="工讀：每月補助金額（元）">
            <input type="number" inputMode="decimal" min={0} value={rates.PART_TIME} onChange={(e) => setRates((r) => ({ ...r, PART_TIME: e.target.value }))} aria-label="工讀每月補助金額" className="input" />
          </Field>
          <Field label="分期付款預設期數（每月一期）">
            <input type="number" inputMode="numeric" min={1} max={12} value={instCount} onChange={(e) => setInstCount(e.target.value)} aria-label="分期預設期數" className="input" />
          </Field>
          <Field label="旅遊金額（改期後，每人，元）">
            <input type="number" inputMode="decimal" min={0} value={tripCost} onChange={(e) => setTripCost(e.target.value)} placeholder="例如 27000" aria-label="旅遊金額" className="input" />
          </Field>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-slate-500">
          年資 = 到職日到基準日的完整月數。<strong>正職／工讀</strong>：月數 × 該類別每月補助金額。
          <strong>混合</strong>（正職與工讀都做過）：正職月數 × 正職金額 ＋ 工讀月數 × 工讀金額，月數由任職經歷段自動算出，可在表格直接修改。
          實際補助不會超過旅遊金額（超過即全額補助），補貼後自付 = 旅遊金額 − 實際補助。
          類別依任職紀錄自動判定，不對時可在表格手動指定。
          {!initial.saved && " 這個年度尚未儲存，請確認後按「儲存」。"}
        </p>
      </div>

      <div className="glass-strong overflow-x-auto rounded-3xl">
        <table className="w-full min-w-[1320px] text-sm">
          <thead className="bg-white/50 text-left text-xs tracking-wide text-slate-500">
            <tr>
              {["姓名", "類別", "到職日", "年資總計", "月數", "補助獎金", "實際補助", "補貼後自付", "參加意願", "付費方式", "備註"].map((h) => (
                <th key={h} className="whitespace-nowrap px-3 py-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/40 dark:divide-slate-700/40">
            {rows.map((r) => {
              const id = r.p.id;
              const mixed = r.category === "MIXED";
              return (
                <tr key={id} className={r.p.active ? "" : "opacity-60"}>
                  <td className="whitespace-nowrap px-3 py-2.5 font-medium text-slate-900">
                    {r.p.name}
                    {!r.p.active && <span className="ml-1 text-xs font-normal text-slate-500">（離職）</span>}
                  </td>
                  <td className="px-3 py-2.5">
                    <select value={override[id] ?? ""} onChange={(e) => setOverride((o) => ({ ...o, [id]: e.target.value as SubsidyCategory | "" }))} aria-label={`${r.p.name} 類別`} className="input w-28 py-1.5 text-xs">
                      <option value="">自動：{SUBSIDY_CATEGORY_LABEL[r.p.autoCategory]}</option>
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {SUBSIDY_CATEGORY_LABEL[c]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">{r.p.hireDate}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{r.seniorityText}</td>
                  <td className="px-3 py-2.5">
                    {mixed ? (
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        正職
                        <input type="number" min={0} step={1} value={ft[id] ?? ""} onChange={(e) => setFt((m) => ({ ...m, [id]: e.target.value }))} placeholder={String(r.calc.ftMonths)} aria-label={`${r.p.name} 正職月數`} className="input w-16 py-1.5 text-xs" />
                        工讀
                        <input type="number" min={0} step={1} value={pt[id] ?? ""} onChange={(e) => setPt((m) => ({ ...m, [id]: e.target.value }))} placeholder={String(r.calc.ptMonths)} aria-label={`${r.p.name} 工讀月數`} className="input w-16 py-1.5 text-xs" />
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <span className="w-8 text-sm tabular-nums text-slate-900">{r.calc.months}</span>
                        調整
                        <input type="number" step={1} value={adjust[id] ?? ""} onChange={(e) => setAdjust((a) => ({ ...a, [id]: e.target.value }))} placeholder="0" aria-label={`${r.p.name} 年資調整（月）`} className="input w-16 py-1.5 text-xs" />
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-semibold tabular-nums text-slate-900">{money(r.calc.bonus)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-slate-600">{trip ? money(r.calc.subsidy) : "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-semibold tabular-nums text-slate-900">
                    {trip ? (r.calc.payable === 0 ? <span className="text-emerald-600">全額補助</span> : money(r.calc.payable)) : "—"}
                  </td>
                  <td className="px-3 py-2.5">
                    <select value={intent[id] ?? ""} onChange={(e) => {
                        const v = e.target.value as SubsidyIntent | "";
                        setIntent((m) => ({ ...m, [id]: v }));
                        // 付費方式只屬於「參加」；改成其他狀態就清掉，之後改回參加要重新選
                        if (v !== "YES") setPayment((m) => ({ ...m, [id]: "" }));
                      }} aria-label={`${r.p.name} 參加意願`} className="input w-24 py-1.5 text-xs">
                      <option value="">未回覆</option>
                      <option value="YES">{SUBSIDY_INTENT_LABEL.YES}</option>
                      <option value="NO">{SUBSIDY_INTENT_LABEL.NO}</option>
                    </select>
                  </td>
                  <td className="px-3 py-2.5">
                    <select value={intent[id] === "YES" ? (payment[id] ?? "") : ""} disabled={intent[id] !== "YES"} onChange={(e) => setPayment((m) => ({ ...m, [id]: e.target.value as SubsidyPayment | "" }))} aria-label={`${r.p.name} 付費方式`} className="input w-28 py-1.5 text-xs disabled:opacity-40">
                      <option value="">{intent[id] === "YES" ? "未選擇" : "—"}</option>
                      <option value="ONE_TIME">{SUBSIDY_PAYMENT_LABEL.ONE_TIME}</option>
                      <option value="INSTALLMENT">{SUBSIDY_PAYMENT_LABEL.INSTALLMENT}</option>
                    </select>
                    {intent[id] === "YES" && payment[id] === "INSTALLMENT" && (
                      <span className="ml-1.5 inline-flex items-center gap-1 text-xs text-slate-500">
                        <input type="number" min={1} max={12} step={1} value={insts[id] ?? ""} onChange={(e) => setInsts((m) => ({ ...m, [id]: e.target.value }))} placeholder={String(defaultInst)} aria-label={`${r.p.name} 分期期數`} className="input w-14 py-1.5 text-xs" />
                        期
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <input value={notes[id] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [id]: e.target.value }))} maxLength={200} aria-label={`${r.p.name} 備註`} placeholder="（選填）" className="input min-w-[10rem] py-1.5 text-xs" />
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={11} className="px-3 py-10 text-center text-slate-500">
                  沒有員工可顯示。
                </td>
              </tr>
            )}
          </tbody>
          <tfoot className="bg-white/50 font-semibold">
            <tr>
              <td className="px-3 py-3" colSpan={5}>
                合計（{rows.length} 人）
              </td>
              <td className="whitespace-nowrap px-3 py-3 tabular-nums">{money(totals.bonus)}</td>
              <td className="whitespace-nowrap px-3 py-3 tabular-nums">{trip ? money(totals.subsidy) : "—"}</td>
              <td className="whitespace-nowrap px-3 py-3 tabular-nums">{trip ? money(totals.payable) : "—"}</td>
              <td colSpan={3} />
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="glass-subtle flex items-center gap-0.5 rounded-2xl p-0.5 text-sm" role="tablist" aria-label="輸出內容">
          {(
            [
              ["subsidy", "補助表"],
              ["intent", "旅遊意願表"],
              ["paid", "已付清表"],
              ["installment", "分期付款表"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={output === key}
              onClick={() => setOutput(key)}
              className={`rounded-xl px-4 py-1.5 transition-colors ${output === key ? "bg-white/85 font-semibold text-slate-900 shadow-sm dark:bg-slate-900/60 dark:text-slate-100" : "text-slate-600 dark:text-slate-400"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" onClick={() => validRef && setPreview(canvas().toDataURL("image/png"))} icon={<Eye className="h-4 w-4" />}>
            預覽圖片
          </Button>
          <Button variant="ghost" onClick={download} icon={<ImageIcon className="h-4 w-4" />}>
            下載圖片
          </Button>
          <Button variant="ghost" onClick={() => validRef && printImage(canvas().toDataURL("image/png"))} icon={<Printer className="h-4 w-4" />}>
            列印
          </Button>
          <SubmitButton type="button" pending={saving} loadingText="儲存中…" onClick={save}>
            儲存
          </SubmitButton>
        </div>
      </div>

      <Dialog open={preview !== null} onClose={() => setPreview(null)} variant="center" maxWidth="xl" className="sm:max-w-3xl">
        <DialogHeader title={titleOf()} subtitle="這張圖就是下載與列印的內容" onClose={() => setPreview(null)} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {preview && <img src={preview} alt={titleOf()} className="w-full rounded-xl border border-slate-200" />}
      </Dialog>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500">{label}</span>
      {children}
    </label>
  );
}
