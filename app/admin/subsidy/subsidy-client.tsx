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
  formatSeniority,
  seniorityMonths,
  subsidyBonus,
  type SubsidyCategory,
} from "@/lib/seniority";
import { canvasToBlob, printImage, renderSubsidyImage, type SubsidyImageRow } from "@/lib/subsidy-image";

type Person = {
  id: string;
  name: string;
  employeeNo: string;
  hireDate: string;
  active: boolean;
  autoCategory: SubsidyCategory;
};
type Entry = { userId: string; adjustMonths: number; category: SubsidyCategory | null; note: string };

const CATEGORIES: SubsidyCategory[] = ["FULL_TIME", "PART_TIME", "MIXED"];
const money = (n: number) => Math.round(n).toLocaleString("en-US");

export function SubsidyClient({
  year,
  yearOptions,
  initial,
  people,
  entries,
}: {
  year: number;
  yearOptions: number[];
  initial: { referenceDate: string; rates: Record<SubsidyCategory, number>; saved: boolean };
  people: Person[];
  entries: Entry[];
}) {
  const router = useRouter();
  const [referenceDate, setReferenceDate] = useState(initial.referenceDate);
  const [rates, setRates] = useState<Record<SubsidyCategory, string>>({
    FULL_TIME: String(initial.rates.FULL_TIME),
    PART_TIME: String(initial.rates.PART_TIME),
    MIXED: String(initial.rates.MIXED),
  });
  const [includeResigned, setIncludeResigned] = useState(false);
  const [adjust, setAdjust] = useState<Record<string, string>>(() =>
    Object.fromEntries(entries.filter((e) => e.adjustMonths !== 0).map((e) => [e.userId, String(e.adjustMonths)])),
  );
  const [override, setOverride] = useState<Record<string, SubsidyCategory | "">>(() =>
    Object.fromEntries(entries.filter((e) => e.category).map((e) => [e.userId, e.category as SubsidyCategory])),
  );
  const [notes, setNotes] = useState<Record<string, string>>(() =>
    Object.fromEntries(entries.filter((e) => e.note).map((e) => [e.userId, e.note])),
  );
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  const rateNum = (c: SubsidyCategory) => Number(rates[c]) || 0;
  const refDate = useMemo(() => new Date(`${referenceDate}T00:00:00`), [referenceDate]);
  const validRef = !isNaN(refDate.getTime());

  const rows: (SubsidyImageRow & { id: string; auto: SubsidyCategory; category: SubsidyCategory })[] = useMemo(
    () =>
      people
        .filter((p) => p.active || includeResigned)
        .map((p) => {
          const category = override[p.id] || p.autoCategory;
          const rate = Number(rates[category]) || 0;
          const base = validRef ? seniorityMonths(new Date(`${p.hireDate}T00:00:00`), refDate) : 0;
          const adj = Math.trunc(Number(adjust[p.id]) || 0);
          const months = Math.max(0, base + adj);
          return {
            id: p.id,
            name: p.name,
            resigned: !p.active,
            hireDate: p.hireDate,
            auto: p.autoCategory,
            category,
            categoryLabel: SUBSIDY_CATEGORY_LABEL[category],
            rate,
            seniorityText: formatSeniority(base),
            months,
            adjustMonths: adj,
            bonus: subsidyBonus(months, rate),
            note: notes[p.id] ?? "",
          };
        }),
    [people, includeResigned, validRef, refDate, adjust, override, notes, rates],
  );
  const total = rows.reduce((s, r) => s + r.bonus, 0);

  async function save() {
    if (!validRef) {
      toast.error("請填寫正確的計算基準日");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/subsidy/${year}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referenceDate,
          rates: { FULL_TIME: rateNum("FULL_TIME"), PART_TIME: rateNum("PART_TIME"), MIXED: rateNum("MIXED") },
          entries: people.map((p) => ({
            userId: p.id,
            adjustMonths: Math.trunc(Number(adjust[p.id]) || 0),
            category: override[p.id] || null,
            note: (notes[p.id] ?? "").trim() || null,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "儲存失敗");
        return;
      }
      toast.success(`已儲存 ${year} 年度資歷補助`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  const canvas = () =>
    renderSubsidyImage(rows, {
      year,
      referenceDate,
      rates: CATEGORIES.map((c) => ({ label: SUBSIDY_CATEGORY_LABEL[c], amount: rateNum(c) })),
    });
  // 檔名用 ASCII：部分瀏覽器遇到中文檔名會丟掉整個名稱
  const filename = `seniority-subsidy-${year}.png`;

  async function download() {
    if (!validRef) return toast.error("請填寫正確的計算基準日");
    const blob = await canvasToBlob(canvas());
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    // iOS Safari 需要連結在文件中才會觸發下載
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
    <div className="space-y-5">
      <div className="glass-strong rounded-3xl p-5 sm:p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="年度">
            <select
              value={year}
              onChange={(e) => router.push(`/admin/subsidy?year=${e.target.value}`)}
              className="input"
            >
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
              <input
                type="checkbox"
                checked={includeResigned}
                onChange={(e) => setIncludeResigned(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              包含已離職員工
            </label>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {CATEGORIES.map((c) => (
            <Field key={c} label={`${SUBSIDY_CATEGORY_LABEL[c]}：每月補助金額（元）`}>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                value={rates[c]}
                onChange={(e) => setRates((r) => ({ ...r, [c]: e.target.value }))}
                aria-label={`${SUBSIDY_CATEGORY_LABEL[c]}每月補助金額`}
                className="input"
              />
            </Field>
          ))}
        </div>

        <p className="mt-3 text-xs leading-relaxed text-slate-500">
          年資 = 到職日到基準日的完整月數；補助獎金 = 計算月數（年資 ± 調整）× 該員工所屬類別的每月補助金額。
          類別依任職紀錄自動判定：只有正職（含約聘）→ 正職；只有工讀／兼職／實習 → 工讀；兩種都有 → 混合；
          判定不對時可在表格裡手動指定。
          {!initial.saved && " 這個年度尚未儲存，三種類別目前都是預設的 500，請確認後按「儲存」。"}
        </p>
      </div>

      <div className="glass-strong overflow-x-auto rounded-3xl">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-white/50 text-left text-xs tracking-wide text-slate-500">
            <tr>
              {["姓名", "類別", "到職日", "年資總計", "年資月數", "調整（月）", "每月補助", "補助獎金", "備註"].map((h) => (
                <th key={h} className="whitespace-nowrap px-3 py-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/40 dark:divide-slate-700/40">
            {rows.map((r) => (
              <tr key={r.id} className={r.resigned ? "opacity-60" : ""}>
                <td className="whitespace-nowrap px-3 py-2.5 font-medium text-slate-900">
                  {r.name}
                  {r.resigned && <span className="ml-1 text-xs font-normal text-slate-500">（離職）</span>}
                </td>
                <td className="px-3 py-2.5">
                  <select
                    value={override[r.id] ?? ""}
                    onChange={(e) => setOverride((o) => ({ ...o, [r.id]: e.target.value as SubsidyCategory | "" }))}
                    aria-label={`${r.name} 類別`}
                    className="input w-28 py-1.5 text-xs"
                  >
                    <option value="">自動：{SUBSIDY_CATEGORY_LABEL[r.auto]}</option>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {SUBSIDY_CATEGORY_LABEL[c]}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">{r.hireDate}</td>
                <td className="whitespace-nowrap px-3 py-2.5">{r.seniorityText}</td>
                <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{r.months}</td>
                <td className="px-3 py-2.5">
                  <input
                    type="number"
                    step={1}
                    value={adjust[r.id] ?? ""}
                    onChange={(e) => setAdjust((a) => ({ ...a, [r.id]: e.target.value }))}
                    placeholder="0"
                    aria-label={`${r.name} 年資調整（月）`}
                    className="input w-20 py-1.5 text-xs"
                  />
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-slate-600">{money(r.rate)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 font-semibold tabular-nums text-slate-900">{money(r.bonus)}</td>
                <td className="px-3 py-2.5">
                  <input
                    value={notes[r.id] ?? ""}
                    onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                    maxLength={200}
                    aria-label={`${r.name} 備註`}
                    placeholder="（選填）"
                    className="input min-w-[10rem] py-1.5 text-xs"
                  />
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={9} className="px-3 py-10 text-center text-slate-500">
                  沒有員工可顯示。
                </td>
              </tr>
            )}
          </tbody>
          <tfoot className="bg-white/50 font-semibold">
            <tr>
              <td className="px-3 py-3" colSpan={7}>
                合計（{rows.length} 人）
              </td>
              <td className="whitespace-nowrap px-3 py-3 tabular-nums">{money(total)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          variant="ghost"
          onClick={() => validRef && setPreview(canvas().toDataURL("image/png"))}
          icon={<Eye className="h-4 w-4" />}
        >
          預覽圖片
        </Button>
        <Button variant="ghost" onClick={download} icon={<ImageIcon className="h-4 w-4" />}>
          下載圖片
        </Button>
        <Button
          variant="ghost"
          onClick={() => validRef && printImage(canvas().toDataURL("image/png"))}
          icon={<Printer className="h-4 w-4" />}
        >
          列印
        </Button>
        <SubmitButton type="button" pending={saving} loadingText="儲存中…" onClick={save}>
          儲存
        </SubmitButton>
      </div>

      <Dialog open={preview !== null} onClose={() => setPreview(null)} variant="center" maxWidth="xl" className="sm:max-w-3xl">
        <DialogHeader title={`${year} 年度資歷補助`} subtitle="這張圖就是下載與列印的內容" onClose={() => setPreview(null)} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {preview && <img src={preview} alt={`${year} 年度資歷補助`} className="w-full rounded-xl border border-slate-200" />}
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
