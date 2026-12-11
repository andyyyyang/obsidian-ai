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

/** 風格：暖米色紙張 + 細線條 + 橄欖綠點綴（極簡雜誌 / 品牌型錄感） */
const C = {
  paper: "#e9e6da",
  ink: "#1d1d18",
  sub: "#5f5f55",
  accent: "#6b7a4f", // 橄欖綠
  line: "#8a897c",
  hair: "#c9c6b8",
  muted: "#8d8b7e",
};
const SERIF = '"Cormorant Garamond","Songti TC","Noto Serif TC","PMingLiU",serif';

function drawBoxes(ctx: CanvasRenderingContext2D, items: BoxItem[], cx: number, cy: number) {
  const size = 17;
  const gap = 7;
  const between = 20;
  ctx.font = `400 16px ${FONT}`;
  const widths = items.map((i) => size + gap + ctx.measureText(i.label).width);
  const total = widths.reduce((s, w) => s + w, 0) + between * (items.length - 1);
  let x = cx - total / 2;
  items.forEach((it, i) => {
    const y = cy - size / 2;
    if (it.checked) {
      ctx.fillStyle = C.accent;
      ctx.fillRect(x + 0.5, y + 0.5, size - 1, size - 1);
      ctx.strokeStyle = C.paper;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 4, y + size / 2);
      ctx.lineTo(x + size / 2 - 0.5, y + size - 5);
      ctx.lineTo(x + size - 4, y + 5);
      ctx.stroke();
    } else {
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
    }
    ctx.fillStyle = C.ink;
    ctx.textAlign = "left";
    ctx.fillText(it.label, x + size + gap, cy);
    x += widths[i] + between;
  });
  ctx.textAlign = "center";
}

/** 紙張顆粒：固定亂數種子，同一張表每次輸出都一樣 */
function paperGrain(ctx: CanvasRenderingContext2D, w: number, h: number) {
  let seed = 20240611;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const n = Math.floor((w * h) / 90);
  for (let i = 0; i < n; i++) {
    const dark = rnd() < 0.55;
    ctx.fillStyle = dark ? `rgba(90,85,60,${0.03 + rnd() * 0.05})` : `rgba(255,255,255,${0.06 + rnd() * 0.1})`;
    const r = rnd() < 0.9 ? 1 : 2;
    ctx.fillRect(rnd() * w, rnd() * h, r, r);
  }
}

export function renderTable(spec: TableSpec): HTMLCanvasElement {
  const scale = 2;
  const margin = 44;
  const topBarH = 46; // 頂端小標列
  const titleH = 120;
  const headH = 54;
  const rowH = spec.rowHeight ?? 52;
  const footH = 56;
  const tableW = spec.columns.reduce((s, c) => s + c.width, 0);
  const lineCount = spec.rows.length + (spec.total ? 1 : 0);
  const width = tableW + margin * 2;
  const height = margin + topBarH + titleH + headH + rowH * lineCount + footH + margin;

  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, width, height);
  paperGrain(ctx, width, height);

  const x0 = margin;
  const right = margin + tableW;
  ctx.textBaseline = "middle";

  // 頂端小標列 + 細線
  ctx.font = `300 18px ${FONT}`;
  ctx.fillStyle = C.ink;
  ctx.textAlign = "left";
  ctx.fillText("員工福利 • 旅遊補助", x0, margin + 16);
  ctx.textAlign = "right";
  ctx.fillStyle = C.sub;
  ctx.fillText("benefits", right, margin + 16);
  ctx.fillStyle = C.line;
  ctx.fillRect(x0, margin + topBarH - 8, tableW, 1);

  // 標題（襯線）+ 副標
  const ty0 = margin + topBarH;
  ctx.textAlign = "left";
  ctx.fillStyle = C.ink;
  ctx.font = `500 34px ${SERIF}`;
  ctx.fillText(spec.title, x0, ty0 + 40);
  ctx.font = `400 15px ${FONT}`;
  ctx.fillStyle = C.sub;
  ctx.fillText(fit(ctx, spec.subtitle, tableW), x0, ty0 + 82);

  const y0 = ty0 + titleH;
  const bold = new Set(spec.boldColumns ?? []);
  const bottom = y0 + headH + lineCount * rowH;

  // 表頭：小字、字距、上下細線
  ctx.fillStyle = C.ink;
  ctx.fillRect(x0, y0, tableW, 1);
  ctx.font = `600 16px ${FONT}`;
  ctx.fillStyle = C.accent;
  ctx.textAlign = "center";
  let x = x0;
  for (const c of spec.columns) {
    ctx.fillText(fit(ctx, c.title, c.width - 12), x + c.width / 2, y0 + headH / 2);
    x += c.width;
  }
  ctx.fillStyle = C.line;
  ctx.fillRect(x0, y0 + headH, tableW, 1);

  // 資料列：僅細橫線
  spec.rows.forEach((r, i) => {
    const y = y0 + headH + i * rowH;
    let cx = x0;
    spec.columns.forEach((c, ci) => {
      const cell = r.cells[ci];
      ctx.textAlign = "center";
      if (typeof cell === "string") {
        ctx.font = `${bold.has(ci) ? 600 : 400} 16px ${FONT}`;
        ctx.fillStyle = r.muted ? C.muted : C.ink;
        ctx.fillText(fit(ctx, cell, c.width - 16), cx + c.width / 2, y + rowH / 2);
      } else if (cell) {
        drawBoxes(ctx, cell.boxes, cx + c.width / 2, y + rowH / 2);
      }
      cx += c.width;
    });
    ctx.fillStyle = C.hair;
    ctx.fillRect(x0, y + rowH - 1, tableW, 1);
  });

  // 合計列：上方實線、綠色粗體
  if (spec.total) {
    const ty = y0 + headH + spec.rows.length * rowH;
    ctx.fillStyle = C.line;
    ctx.fillRect(x0, ty, tableW, 1);
    ctx.font = `700 17px ${FONT}`;
    ctx.fillStyle = C.accent;
    ctx.textAlign = "center";
    let tx = x0;
    spec.columns.forEach((c, ci) => {
      if (spec.total![ci]) ctx.fillText(fit(ctx, spec.total![ci], c.width - 12), tx + c.width / 2, ty + rowH / 2);
      tx += c.width;
    });
  }

  // 底線 + 頁尾
  ctx.fillStyle = C.ink;
  ctx.fillRect(x0, bottom, tableW, 1);
  ctx.font = `300 15px ${FONT}`;
  ctx.fillStyle = C.sub;
  ctx.textAlign = "right";
  ctx.fillText("leave system", right - 150, bottom + 30);
  ctx.fillStyle = C.line;
  ctx.fillRect(right - 130, bottom + 30, 130, 1);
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
    `<!doctype html><html><head><meta charset="utf-8"><title>列印</title><style>@page{size:A4 landscape;margin:8mm}html,body{margin:0;background:#e9e6da;-webkit-print-color-adjust:exact;print-color-adjust:exact}img{width:100%;display:block}</style></head><body><img id="p" src="${dataUrl}"></body></html>`,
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
