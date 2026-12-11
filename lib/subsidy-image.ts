/**
 * 把表格畫成圖片（canvas）：資歷補助表、旅遊意願表共用同一個繪圖器。
 * 下載、預覽、列印都用同一張圖，三者一定一致。只能在瀏覽器執行。
 */
export type BoxItem = { label: string; checked: boolean };
export type Cell = string | { boxes: BoxItem[] };

export type TableSpec = {
  title: string;
  subtitle: string;
  columns: { title: string; width: number }[];
  /** 需要粗體的欄位索引 */
  boldColumns?: number[];
  rows: { cells: Cell[]; muted?: boolean }[];
  /** 最後一列合計（長度同 columns） */
  total?: string[];
  rowHeight?: number;
};

const FONT = '"PingFang TC","Noto Sans TC","Microsoft JhengHei","Heiti TC",sans-serif';

function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t}…`;
}

/** 配色：沿用特休系統的淺色介面（iOS 藍、圓角卡片） */
const C = {
  page: "#eef2fa",
  card: "#ffffff",
  ink: "#0f1b3d",
  sub: "#5b6785",
  accent: "#0a84ff",
  head: "#e8f1ff",
  headInk: "#12306b",
  zebra: "#f7f9fd",
  line: "#e3e8f2",
  muted: "#8a93a8",
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBoxes(ctx: CanvasRenderingContext2D, items: BoxItem[], cx: number, cy: number) {
  const size = 18;
  const gap = 7;
  const between = 18;
  ctx.font = `400 16px ${FONT}`;
  const widths = items.map((i) => size + gap + ctx.measureText(i.label).width);
  const total = widths.reduce((s, w) => s + w, 0) + between * (items.length - 1);
  let x = cx - total / 2;
  items.forEach((it, i) => {
    const y = cy - size / 2;
    roundRect(ctx, x + 0.75, y + 0.75, size - 1.5, size - 1.5, 5);
    if (it.checked) {
      ctx.fillStyle = C.accent;
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 4.5, y + size / 2);
      ctx.lineTo(x + size / 2 - 0.5, y + size - 5);
      ctx.lineTo(x + size - 4, y + 5);
      ctx.stroke();
    } else {
      ctx.strokeStyle = "#9aa6c0";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.fillStyle = C.ink;
    ctx.textAlign = "left";
    ctx.fillText(it.label, x + size + gap, cy);
    x += widths[i] + between;
  });
  ctx.textAlign = "center";
}

export function renderTable(spec: TableSpec): HTMLCanvasElement {
  const scale = 2;
  const margin = 28; // 頁面邊距（淺灰藍底）
  const pad = 28; // 卡片內距
  const titleH = 92;
  const headH = 54;
  const rowH = spec.rowHeight ?? 52;
  const tableW = spec.columns.reduce((s, c) => s + c.width, 0);
  const lineCount = spec.rows.length + (spec.total ? 1 : 0);
  const cardW = tableW + pad * 2;
  const cardH = pad + titleH + headH + rowH * lineCount + pad;
  const width = cardW + margin * 2;
  const height = cardH + margin * 2;

  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.fillStyle = C.page;
  ctx.fillRect(0, 0, width, height);

  // 白色圓角卡片 + 柔和陰影
  ctx.save();
  ctx.shadowColor = "rgba(30,50,110,0.14)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = C.card;
  roundRect(ctx, margin, margin, cardW, cardH, 24);
  ctx.fill();
  ctx.restore();

  const x0 = margin + pad;
  const top = margin + pad;

  // 標題：左側藍色強調條
  ctx.fillStyle = C.accent;
  roundRect(ctx, x0, top + 4, 6, 30, 3);
  ctx.fill();
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = C.ink;
  ctx.font = `700 26px ${FONT}`;
  ctx.fillText(spec.title, x0 + 18, top + 19);
  ctx.font = `400 15px ${FONT}`;
  ctx.fillStyle = C.sub;
  ctx.fillText(fit(ctx, spec.subtitle, tableW - 18), x0 + 18, top + 58);

  const y0 = top + titleH;
  const bold = new Set(spec.boldColumns ?? []);
  const bottom = y0 + headH + lineCount * rowH;

  // 表格外框（圓角裁切）
  ctx.save();
  roundRect(ctx, x0, y0, tableW, bottom - y0, 14);
  ctx.clip();

  // 表頭
  ctx.fillStyle = C.head;
  ctx.fillRect(x0, y0, tableW, headH);
  ctx.fillStyle = C.headInk;
  ctx.font = `700 17px ${FONT}`;
  ctx.textAlign = "center";
  let x = x0;
  for (const c of spec.columns) {
    ctx.fillText(fit(ctx, c.title, c.width - 12), x + c.width / 2, y0 + headH / 2);
    x += c.width;
  }

  // 資料列（斑馬紋 + 細橫線）
  spec.rows.forEach((r, i) => {
    const y = y0 + headH + i * rowH;
    if (i % 2 === 1) {
      ctx.fillStyle = C.zebra;
      ctx.fillRect(x0, y, tableW, rowH);
    }
    let cx = x0;
    spec.columns.forEach((c, ci) => {
      const cell = r.cells[ci];
      ctx.textAlign = "center";
      if (typeof cell === "string") {
        ctx.font = `${bold.has(ci) ? 700 : 400} 16px ${FONT}`;
        ctx.fillStyle = r.muted ? C.muted : bold.has(ci) ? C.ink : "#2b3552";
        ctx.fillText(fit(ctx, cell, c.width - 16), cx + c.width / 2, y + rowH / 2);
      } else if (cell) {
        drawBoxes(ctx, cell.boxes, cx + c.width / 2, y + rowH / 2);
      }
      cx += c.width;
    });
    ctx.fillStyle = C.line;
    ctx.fillRect(x0, y + rowH - 1, tableW, 1);
  });

  // 合計列
  if (spec.total) {
    const ty = y0 + headH + spec.rows.length * rowH;
    ctx.fillStyle = C.head;
    ctx.fillRect(x0, ty, tableW, rowH);
    ctx.fillStyle = C.headInk;
    ctx.font = `700 17px ${FONT}`;
    ctx.textAlign = "center";
    let tx = x0;
    spec.columns.forEach((c, ci) => {
      if (spec.total![ci]) ctx.fillText(fit(ctx, spec.total![ci], c.width - 12), tx + c.width / 2, ty + rowH / 2);
      tx += c.width;
    });
  }
  ctx.restore();

  // 外框
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  roundRect(ctx, x0 + 0.5, y0 + 0.5, tableW - 1, bottom - y0 - 1, 14);
  ctx.stroke();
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
    `<!doctype html><html><head><meta charset="utf-8"><title>列印</title><style>@page{size:A4 landscape;margin:8mm}html,body{margin:0;background:#eef2fa;-webkit-print-color-adjust:exact;print-color-adjust:exact}img{width:100%;display:block}</style></head><body><img id="p" src="${dataUrl}"></body></html>`,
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
