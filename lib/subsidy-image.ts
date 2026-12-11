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

function drawBoxes(ctx: CanvasRenderingContext2D, items: BoxItem[], cx: number, cy: number) {
  const size = 17;
  const gap = 6;
  const between = 18;
  ctx.font = `400 16px ${FONT}`;
  const widths = items.map((i) => size + gap + ctx.measureText(i.label).width);
  const total = widths.reduce((s, w) => s + w, 0) + between * (items.length - 1);
  let x = cx - total / 2;
  items.forEach((it, i) => {
    const y = cy - size / 2;
    ctx.strokeStyle = "#333333";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 0.75, y + 0.75, size - 1.5, size - 1.5);
    if (it.checked) {
      ctx.beginPath();
      ctx.moveTo(x + 3.5, y + size / 2);
      ctx.lineTo(x + size / 2 - 0.5, y + size - 4);
      ctx.lineTo(x + size - 3, y + 4);
      ctx.stroke();
    }
    ctx.fillStyle = "#111111";
    ctx.textAlign = "left";
    ctx.fillText(it.label, x + size + gap, cy);
    x += widths[i] + between;
  });
  ctx.textAlign = "center";
}

export function renderTable(spec: TableSpec): HTMLCanvasElement {
  const scale = 2;
  const margin = 24;
  const titleH = 96;
  const headH = 56;
  const rowH = spec.rowHeight ?? 52;
  const tableW = spec.columns.reduce((s, c) => s + c.width, 0);
  const lineCount = spec.rows.length + (spec.total ? 1 : 0);
  const width = tableW + margin * 2;
  const height = margin + titleH + headH + rowH * lineCount + margin;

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
  ctx.fillText(spec.title, margin, margin + 30);
  ctx.font = `400 15px ${FONT}`;
  ctx.fillStyle = "#555555";
  ctx.fillText(fit(ctx, spec.subtitle, tableW), margin, margin + 66);

  const x0 = margin;
  const y0 = margin + titleH;
  const bold = new Set(spec.boldColumns ?? []);

  // 表頭
  ctx.fillStyle = "#f3f4f6";
  ctx.fillRect(x0, y0, tableW, headH);
  ctx.fillStyle = "#111111";
  ctx.font = `700 17px ${FONT}`;
  ctx.textAlign = "center";
  let x = x0;
  for (const c of spec.columns) {
    ctx.fillText(fit(ctx, c.title, c.width - 12), x + c.width / 2, y0 + headH / 2);
    x += c.width;
  }

  // 資料列
  spec.rows.forEach((r, i) => {
    const y = y0 + headH + i * rowH;
    let cx = x0;
    spec.columns.forEach((c, ci) => {
      const cell = r.cells[ci];
      ctx.textAlign = "center";
      if (typeof cell === "string") {
        ctx.font = `${bold.has(ci) ? 700 : 400} 16px ${FONT}`;
        ctx.fillStyle = r.muted ? "#777777" : "#111111";
        ctx.fillText(fit(ctx, cell, c.width - 16), cx + c.width / 2, y + rowH / 2);
      } else if (cell) {
        drawBoxes(ctx, cell.boxes, cx + c.width / 2, y + rowH / 2);
      }
      cx += c.width;
    });
  });

  // 合計列
  if (spec.total) {
    const ty = y0 + headH + spec.rows.length * rowH;
    ctx.fillStyle = "#f3f4f6";
    ctx.fillRect(x0, ty, tableW, rowH);
    ctx.fillStyle = "#111111";
    ctx.font = `700 17px ${FONT}`;
    ctx.textAlign = "center";
    let tx = x0;
    spec.columns.forEach((c, ci) => {
      if (spec.total![ci]) ctx.fillText(fit(ctx, spec.total![ci], c.width - 12), tx + c.width / 2, ty + rowH / 2);
      tx += c.width;
    });
  }

  // 格線
  const bottom = y0 + headH + lineCount * rowH;
  ctx.strokeStyle = "#c9ccd1";
  ctx.lineWidth = 1;
  ctx.strokeRect(x0 + 0.5, y0 + 0.5, tableW, bottom - y0);
  for (let i = 0; i <= lineCount; i++) {
    const ly = y0 + headH + i * rowH;
    ctx.beginPath();
    ctx.moveTo(x0, ly + 0.5);
    ctx.lineTo(x0 + tableW, ly + 0.5);
    ctx.stroke();
  }
  let vx = x0;
  for (const c of spec.columns.slice(0, -1)) {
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
    `<!doctype html><html><head><meta charset="utf-8"><title>列印</title><style>@page{size:A4 landscape;margin:10mm}html,body{margin:0}img{width:100%;display:block}</style></head><body><img id="p" src="${dataUrl}"></body></html>`,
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
