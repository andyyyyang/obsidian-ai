/**
 * 把資歷補助表畫成圖片（canvas）。下載、預覽、列印都用同一張圖，三者看到的一定一致。
 * 只能在瀏覽器執行。
 */
export type SubsidyImageRow = {
  name: string;
  resigned: boolean;
  hireDate: string; // yyyy-MM-dd
  categoryLabel: string; // 正職 / 工讀 / 混合
  rate: number; // 此人適用的每月補助金額
  seniorityText: string; // "3 年 4 個月"
  months: number; // 含調整後的計算月數
  adjustMonths: number;
  bonus: number;
  note: string;
};

export type SubsidyImageMeta = {
  year: number;
  referenceDate: string; // yyyy-MM-dd
  /** 副標題顯示三種類別的金額 */
  rates: { label: string; amount: number }[];
};

const FONT = '"PingFang TC","Noto Sans TC","Microsoft JhengHei","Heiti TC",sans-serif';
const COLUMNS = [
  { key: "name", title: "姓名", width: 130 },
  { key: "category", title: "類別", width: 90 },
  { key: "hire", title: "到職日", width: 140 },
  { key: "seniority", title: "年資總計", width: 150 },
  { key: "months", title: "計算月數", width: 105 },
  { key: "rate", title: "每月補助金額", width: 135 },
  { key: "bonus", title: "補助獎金", width: 140 },
  { key: "note", title: "備註", width: 260 },
] as const;

const money = (n: number) => Math.round(n).toLocaleString("en-US");
const dotted = (d: string) => d.replaceAll("-", ".");

function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t}…`;
}

export function renderSubsidyImage(rows: SubsidyImageRow[], meta: SubsidyImageMeta): HTMLCanvasElement {
  const scale = 2;
  const margin = 24;
  const titleH = 96;
  const headH = 56;
  const rowH = 52;
  const tableW = COLUMNS.reduce((s, c) => s + c.width, 0);
  const width = tableW + margin * 2;
  const height = margin + titleH + headH + rowH * (rows.length + 1) + margin;

  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  // 標題
  ctx.fillStyle = "#111111";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `700 26px ${FONT}`;
  ctx.fillText(`${meta.year} 年度資歷補助`, margin, margin + 30);
  ctx.font = `400 15px ${FONT}`;
  ctx.fillStyle = "#555555";
  ctx.fillText(
    `年資以 ${dotted(meta.referenceDate)} 計算　·　每月補助金額　${meta.rates.map((r) => `${r.label} ${money(r.amount)}`).join("　")}　·　補助獎金 = 計算月數 × 每月補助金額`,
    margin,
    margin + 66,
  );

  const x0 = margin;
  const y0 = margin + titleH;

  // 表頭
  ctx.fillStyle = "#f3f4f6";
  ctx.fillRect(x0, y0, tableW, headH);
  ctx.fillStyle = "#111111";
  ctx.font = `700 17px ${FONT}`;
  ctx.textAlign = "center";
  let x = x0;
  for (const c of COLUMNS) {
    ctx.fillText(c.title, x + c.width / 2, y0 + headH / 2);
    x += c.width;
  }

  // 資料列
  const total = rows.reduce((s, r) => s + r.bonus, 0);
  rows.forEach((r, i) => {
    const y = y0 + headH + i * rowH;
    const cells = [
      r.resigned ? `${r.name}（離職）` : r.name,
      r.categoryLabel,
      dotted(r.hireDate),
      r.seniorityText,
      r.adjustMonths ? `${r.months}（${r.adjustMonths > 0 ? "+" : ""}${r.adjustMonths}）` : String(r.months),
      money(r.rate),
      money(r.bonus),
      r.note,
    ];
    let cx = x0;
    COLUMNS.forEach((c, ci) => {
      const bold = c.key === "name" || c.key === "bonus";
      ctx.font = `${bold ? 700 : 400} 16px ${FONT}`;
      ctx.fillStyle = r.resigned ? "#777777" : "#111111";
      ctx.textAlign = "center";
      ctx.fillText(fit(ctx, cells[ci], c.width - 16), cx + c.width / 2, y + rowH / 2);
      cx += c.width;
    });
  });

  // 合計列
  const ty = y0 + headH + rows.length * rowH;
  ctx.fillStyle = "#f3f4f6";
  ctx.fillRect(x0, ty, tableW, rowH);
  ctx.fillStyle = "#111111";
  ctx.font = `700 17px ${FONT}`;
  ctx.textAlign = "center";
  ctx.fillText("合計", x0 + COLUMNS[0].width / 2, ty + rowH / 2);
  const bonusX = x0 + COLUMNS.slice(0, 6).reduce((s, c) => s + c.width, 0);
  ctx.fillText(money(total), bonusX + COLUMNS[6].width / 2, ty + rowH / 2);

  // 格線
  ctx.strokeStyle = "#c9ccd1";
  ctx.lineWidth = 1;
  const bottom = ty + rowH;
  ctx.strokeRect(x0 + 0.5, y0 + 0.5, tableW, bottom - y0);
  for (let i = 0; i <= rows.length + 1; i++) {
    const ly = y0 + headH + i * rowH - (i === 0 ? 0 : 0);
    ctx.beginPath();
    ctx.moveTo(x0, ly + 0.5);
    ctx.lineTo(x0 + tableW, ly + 0.5);
    ctx.stroke();
  }
  let vx = x0;
  for (const c of COLUMNS.slice(0, -1)) {
    vx += c.width;
    ctx.beginPath();
    ctx.moveTo(vx + 0.5, y0);
    ctx.lineTo(vx + 0.5, bottom);
    ctx.stroke();
  }
  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("無法產生圖片"))), "image/png"),
  );
}

/** 用隱藏的 iframe 列印圖片，不離開目前頁面 */
export function printImage(dataUrl: string): void {
  const frame = document.createElement("iframe");
  frame.setAttribute("data-print-frame", "");
  Object.assign(frame.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>資歷補助</title><style>@page{size:A4 landscape;margin:10mm}html,body{margin:0}img{width:100%;display:block}</style></head><body><img id="p" src="${dataUrl}"></body></html>`,
  );
  doc.close();
  const img = doc.getElementById("p") as HTMLImageElement;
  const go = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 60_000);
  };
  if (img.complete) go();
  else img.onload = go;
}
