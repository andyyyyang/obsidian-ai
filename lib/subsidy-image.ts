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

export type InstallmentPerson = {
  name: string;
  employeeNo: string;
  department: string;
  hireDate: string;
  total: number;
  amounts: number[]; // 每期金額（最多 6 期）
  muted?: boolean;
};
export type ReceiptPerson = {
  name: string;
  employeeNo: string;
  department: string;
  hireDate: string;
  trip: number;
  subsidy: number;
  payable: number;
  muted?: boolean;
};

/** 一份要輸出的表單：都排成 A4（可多頁） */
export type Sheet =
  | { kind: "table"; spec: TableSpec }
  | { kind: "installment"; title: string; subtitle: string; people: InstallmentPerson[] }
  | { kind: "receipt"; year: number; people: ReceiptPerson[] };

export const sheetOrientation = (s: Sheet): "landscape" | "portrait" => (s.kind === "table" ? "landscape" : "portrait");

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

// A4 @300dpi
const A4_LONG = 3508;
const A4_SHORT = 2480;

/** 一次付清、分期表單共用的報名備註 */
export const SIGNUP_NOTE = "備註：已確定報名行程，報名後無法退訂；若有人為因素或離職退訂，須全額負擔，公司補助也會一併取消。";

/** 依寬度換行畫字（中文逐字換行），回傳畫了幾行 */
function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lineH: number): number {
  let line = "";
  let n = 0;
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxW && line) {
      ctx.fillText(line, x, y + n * lineH);
      line = ch;
      n++;
    } else line += ch;
  }
  if (line) {
    ctx.fillText(line, x, y + n * lineH);
    n++;
  }
  return n;
}

const money = (n: number) => Math.round(n).toLocaleString("en-US");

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

function box(ctx: CanvasRenderingContext2D, x: number, y: number, size = 17) {
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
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

/** 建立一張 A4 空白頁（紙張底），回傳 canvas 與「邏輯座標」下的寬高 */
function newPage(logicalW: number, orientation: "landscape" | "portrait") {
  const cw = orientation === "landscape" ? A4_LONG : A4_SHORT;
  const ch = orientation === "landscape" ? A4_SHORT : A4_LONG;
  const k = cw / logicalW;
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(k, k);
  const w = logicalW;
  const h = ch / k;
  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, w, h);
  paperGrain(ctx, w, h);
  ctx.textBaseline = "middle";
  return { canvas, ctx, w, h };
}

/** 頂端小標列；第一頁另畫大標題與副標，後續頁只畫小標題 */
function drawTop(ctx: CanvasRenderingContext2D, w: number, margin: number, first: boolean, title: string, subtitle: string): number {
  const tableW = w - margin * 2;
  ctx.font = `300 18px ${FONT}`;
  ctx.fillStyle = C.ink;
  ctx.textAlign = "left";
  ctx.fillText("員工福利 • 旅遊補助", margin, margin + 16);
  ctx.textAlign = "right";
  ctx.fillStyle = C.sub;
  ctx.fillText("benefits", w - margin, margin + 16);
  ctx.fillStyle = C.line;
  ctx.fillRect(margin, margin + 38, tableW, 1);
  const ty0 = margin + 46;
  ctx.textAlign = "left";
  if (first) {
    ctx.fillStyle = C.ink;
    ctx.font = `500 34px ${SERIF}`;
    ctx.fillText(title, margin, ty0 + 38);
    ctx.font = `400 15px ${FONT}`;
    ctx.fillStyle = C.sub;
    ctx.fillText(fit(ctx, subtitle, tableW), margin, ty0 + 78);
    return ty0 + 112;
  }
  ctx.fillStyle = C.ink;
  ctx.font = `500 22px ${SERIF}`;
  ctx.fillText(`${title}（續）`, margin, ty0 + 20);
  return ty0 + 48;
}

function drawFooter(ctx: CanvasRenderingContext2D, w: number, h: number, margin: number, page: number, pages: number) {
  const y = h - margin - 6;
  ctx.fillStyle = C.line;
  ctx.fillRect(margin, y - 18, w - margin * 2, 1);
  ctx.font = `300 14px ${FONT}`;
  ctx.fillStyle = C.sub;
  ctx.textAlign = "left";
  ctx.fillText("leave system", margin, y);
  ctx.textAlign = "right";
  ctx.fillText(`第 ${page} / ${pages} 頁`, w - margin, y);
}

// ───────────────────────── 一般表格（補助表、意願表）：A4 橫向、自動分頁 ─────────────────────────
function renderTablePages(spec: TableSpec): HTMLCanvasElement[] {
  const margin = 44;
  const headH = 50;
  const rowH = spec.rowHeight ?? 46;
  const tableW = spec.columns.reduce((s, c) => s + c.width, 0);
  const W = tableW + margin * 2;
  const H = (W * A4_SHORT) / A4_LONG;
  const footH = 44;
  const bold = new Set(spec.boldColumns ?? []);

  type Item = { cells: Cell[] | string[]; muted?: boolean; total?: boolean };
  const items: Item[] = spec.rows.map((r) => ({ cells: r.cells, muted: r.muted }));
  if (spec.total) items.push({ cells: spec.total, total: true });

  const firstTop = margin + 46 + 112;
  const nextTop = margin + 46 + 48;
  const cap = (top: number) => Math.max(1, Math.floor((H - margin - footH - top - headH) / rowH));
  const pages: Item[][] = [];
  let i = 0;
  while (i < items.length || pages.length === 0) {
    const n = cap(pages.length === 0 ? firstTop : nextTop);
    pages.push(items.slice(i, i + n));
    i += n;
    if (i >= items.length) break;
  }

  return pages.map((chunk, pi) => {
    const { canvas, ctx } = newPage(W, "landscape");
    const x0 = margin;
    const y0 = drawTop(ctx, W, margin, pi === 0, spec.title, spec.subtitle);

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

    chunk.forEach((r, ri) => {
      const y = y0 + headH + ri * rowH;
      if (r.total) {
        ctx.fillStyle = C.line;
        ctx.fillRect(x0, y, tableW, 1);
      }
      let cx = x0;
      spec.columns.forEach((c, ci) => {
        const cell = r.cells[ci];
        ctx.textAlign = "center";
        if (typeof cell === "string") {
          if (r.total) {
            ctx.font = `700 17px ${FONT}`;
            ctx.fillStyle = C.accent;
          } else {
            ctx.font = `${bold.has(ci) ? 600 : 400} 16px ${FONT}`;
            ctx.fillStyle = r.muted ? C.muted : C.ink;
          }
          if (cell) ctx.fillText(fit(ctx, cell, c.width - 16), cx + c.width / 2, y + rowH / 2);
        } else if (cell) {
          drawBoxes(ctx, cell.boxes, cx + c.width / 2, y + rowH / 2);
        }
        cx += c.width;
      });
      if (!r.total) {
        ctx.fillStyle = C.hair;
        ctx.fillRect(x0, y + rowH - 1, tableW, 1);
      }
    });
    const bottom = y0 + headH + chunk.length * rowH;
    ctx.fillStyle = C.ink;
    ctx.fillRect(x0, bottom, tableW, 1);
    drawFooter(ctx, W, H, margin, pi + 1, pages.length);
    return canvas;
  });
}

// ───────────────────────── 分期付款表：A4 直向，每人一張明細（最多 6 期） ─────────────────────────
function renderInstallmentPages(sheet: Extract<Sheet, { kind: "installment" }>): HTMLCanvasElement[] {
  const W = 860;
  const H = (W * A4_LONG) / A4_SHORT;
  const margin = 40;
  const tableW = W - margin * 2;
  const footH = 40;
  const noteH = 50;
  const colW = [64, 130, 180, 92, tableW - 64 - 130 - 180 - 92];
  const cols = ["期別", "應付金額", "付款日期", "已收款", "簽收人簽名"];
  const infoH = 108;
  const thH = 34;
  const trH = 42;
  const gap = 30;
  const blockH = (n: number) => infoH + thH + trH * (n + 1) + gap;

  const firstTop = margin + 46 + 112;
  const nextTop = margin + 46 + 48;
  const pages: InstallmentPerson[][] = [];
  let cur: InstallmentPerson[] = [];
  let used = 0;
  let top = firstTop;
  for (const p of sheet.people) {
    const bh = blockH(p.amounts.length);
    if (cur.length > 0 && used + bh > H - margin - footH - noteH - top) {
      pages.push(cur);
      cur = [];
      used = 0;
      top = nextTop;
    }
    cur.push(p);
    used += bh;
  }
  pages.push(cur);

  return pages.map((chunk, pi) => {
    const { canvas, ctx } = newPage(W, "portrait");
    let y = drawTop(ctx, W, margin, pi === 0, sheet.title, sheet.subtitle);
    if (chunk.length === 0) {
      ctx.fillStyle = C.sub;
      ctx.font = `400 16px ${FONT}`;
      ctx.textAlign = "left";
      ctx.fillText("目前沒有選擇「分期」的員工。", margin, y + 20);
    }
    for (const p of chunk) {
      // 員工資料列
      ctx.fillStyle = C.ink;
      ctx.fillRect(margin, y, tableW, 1);
      const cells: [string, string][] = [
        ["姓名", p.name],
        ["員工編號", p.employeeNo],
        ["部門", p.department || "—"],
        ["到職日", p.hireDate.replaceAll("-", ".")],
        ["應付總額", `NT$ ${money(p.total)}`],
        ["分期數", `${p.amounts.length} 期`],
        ["每期約", `NT$ ${money(Math.max(...p.amounts))}`],
      ];
      const cw = tableW / 4;
      cells.forEach(([label, value], i) => {
        const cx = margin + (i % 4) * cw;
        const cy = y + 12 + Math.floor(i / 4) * 48;
        ctx.textAlign = "left";
        ctx.font = `600 12px ${FONT}`;
        ctx.fillStyle = C.accent;
        ctx.fillText(label, cx + 6, cy + 8);
        ctx.font = `${i === 0 ? 700 : 400} ${i === 0 ? 20 : 16}px ${FONT}`;
        ctx.fillStyle = p.muted ? C.muted : C.ink;
        ctx.fillText(fit(ctx, value, cw - 14), cx + 6, cy + 27);
      });
      y += infoH;
      // 分期表
      ctx.fillStyle = C.line;
      ctx.fillRect(margin, y, tableW, 1);
      ctx.font = `600 14px ${FONT}`;
      ctx.fillStyle = C.accent;
      ctx.textAlign = "center";
      let x = margin;
      cols.forEach((t, i) => {
        ctx.fillText(t, x + colW[i] / 2, y + thH / 2);
        x += colW[i];
      });
      y += thH;
      ctx.fillStyle = C.line;
      ctx.fillRect(margin, y, tableW, 1);
      p.amounts.forEach((amt, ri) => {
        const ry = y + ri * trH;
        let cx = margin;
        ctx.textAlign = "center";
        ctx.font = `400 16px ${FONT}`;
        ctx.fillStyle = C.ink;
        ctx.fillText(`第 ${ri + 1} 期`, cx + colW[0] / 2, ry + trH / 2);
        cx += colW[0];
        ctx.font = `600 16px ${FONT}`;
        ctx.fillText(money(amt), cx + colW[1] / 2, ry + trH / 2);
        cx += colW[1];
        ctx.font = `300 14px ${FONT}`;
        ctx.fillStyle = C.muted;
        ctx.fillText("　　年　　月　　日", cx + colW[2] / 2, ry + trH / 2);
        cx += colW[2];
        box(ctx, cx + colW[3] / 2 - 8.5, ry + trH / 2 - 8.5);
        cx += colW[3];
        ctx.fillStyle = C.hair;
        ctx.fillRect(margin, ry + trH - 1, tableW, 1);
        // 簽名欄的書寫底線
        ctx.fillRect(cx + 16, ry + trH - 8, colW[4] - 32, 1);
      });
      y += p.amounts.length * trH;
      // 合計列
      ctx.font = `700 15px ${FONT}`;
      ctx.fillStyle = C.accent;
      ctx.textAlign = "center";
      ctx.fillText("合計", margin + colW[0] / 2, y + trH / 2);
      ctx.fillText(money(p.amounts.reduce((s, a) => s + a, 0)), margin + colW[0] + colW[1] / 2, y + trH / 2);
      ctx.fillStyle = C.ink;
      ctx.fillRect(margin, y + trH, tableW, 1);
      y += trH + gap;
    }
    ctx.font = `400 13px ${FONT}`;
    ctx.fillStyle = C.sub;
    ctx.textAlign = "left";
    wrapText(ctx, SIGNUP_NOTE, margin, H - margin - footH - noteH + 18, tableW, 20);
    drawFooter(ctx, W, H, margin, pi + 1, pages.length);
    return canvas;
  });
}

// ───────────────────────── 一次付清：兩聯單（存根聯 + 收據聯），一人一張 A4 ─────────────────────────
const DIGIT = "零壹貳參肆伍陸柒捌玖";
/** 金額轉中文大寫（收據用）：1,250 → 壹仟貳佰伍拾 */
export function toChineseUpper(n: number): string {
  let v = Math.max(0, Math.round(n));
  if (v === 0) return "零";
  const unit = ["", "拾", "佰", "仟"];
  const big = ["", "萬", "億"];
  let out = "";
  let part = 0;
  while (v > 0) {
    const chunk = v % 10000;
    v = Math.floor(v / 10000);
    if (chunk > 0) {
      let t = "";
      const digits = String(chunk).padStart(4, "0");
      let zero = false;
      for (let i = 0; i < 4; i++) {
        const d = Number(digits[i]);
        const u = unit[3 - i];
        if (d === 0) zero = t !== "" ? true : zero;
        else {
          if (zero) t += "零";
          zero = false;
          t += DIGIT[d] + u;
        }
      }
      out = t + big[part] + out;
    } else if (out && !out.startsWith("零")) out = "零" + out;
    part++;
  }
  return out;
}

function renderReceiptPages(sheet: Extract<Sheet, { kind: "receipt" }>): HTMLCanvasElement[] {
  const W = 860;
  const H = (W * A4_LONG) / A4_SHORT;
  const margin = 44;
  const innerW = W - margin * 2;
  const list: (ReceiptPerson | null)[] = sheet.people.length > 0 ? sheet.people : [null];

  return list.map((p, idx) => {
    const { canvas, ctx } = newPage(W, "portrait");
    if (!p) {
      ctx.fillStyle = C.sub;
      ctx.font = `400 16px ${FONT}`;
      ctx.textAlign = "left";
      ctx.fillText("目前沒有選擇「一次付清」的員工。", margin, margin + 20);
      return canvas;
    }
    const halfH = (H - margin * 2) / 2;
    const parts = [
      { top: margin, tag: "第一聯｜公司存根", title: "收款存根", stub: true },
      { top: margin + halfH, tag: "第二聯｜員工收據", title: "收　據", stub: false },
    ];
    parts.forEach((part) => {
      const t = part.top + (part.stub ? 0 : 22);
      // 小標列
      ctx.textAlign = "left";
      ctx.font = `600 14px ${FONT}`;
      ctx.fillStyle = C.accent;
      ctx.fillText(part.tag, margin, t + 12);
      ctx.textAlign = "right";
      ctx.font = `300 14px ${FONT}`;
      ctx.fillStyle = C.sub;
      ctx.fillText(`No. ${sheet.year}-${p.employeeNo}`, W - margin, t + 12);
      ctx.fillStyle = C.line;
      ctx.fillRect(margin, t + 30, innerW, 1);
      // 標題
      ctx.textAlign = "left";
      ctx.fillStyle = C.ink;
      ctx.font = `500 30px ${SERIF}`;
      ctx.fillText(part.title, margin, t + 66);
      ctx.font = `400 14px ${FONT}`;
      ctx.fillStyle = C.sub;
      ctx.textAlign = "right";
      ctx.fillText(`${sheet.year} 年度員工旅遊自付款`, W - margin, t + 66);
      // 員工資料
      const info: [string, string][] = [
        ["姓名", p.name],
        ["員工編號", p.employeeNo],
        ["部門", p.department || "—"],
        ["到職日", p.hireDate.replaceAll("-", ".")],
      ];
      const iy = t + 92;
      ctx.fillStyle = C.ink;
      ctx.fillRect(margin, iy, innerW, 1);
      info.forEach(([label, value], i) => {
        const cx = margin + (i * innerW) / 4;
        ctx.textAlign = "left";
        ctx.font = `600 12px ${FONT}`;
        ctx.fillStyle = C.accent;
        ctx.fillText(label, cx + 4, iy + 18);
        ctx.font = `${i === 0 ? 700 : 400} ${i === 0 ? 19 : 16}px ${FONT}`;
        ctx.fillStyle = C.ink;
        ctx.fillText(fit(ctx, value, innerW / 4 - 10), cx + 4, iy + 42);
      });
      // 金額
      const ay = iy + 62;
      ctx.fillStyle = C.line;
      ctx.fillRect(margin, ay, innerW, 1);
      const amt: [string, string, boolean][] = [
        ["旅遊金額", `NT$ ${money(p.trip)}`, false],
        ["公司補助", `NT$ ${money(p.subsidy)}`, false],
        ["本人應付（自付）", `NT$ ${money(p.payable)}`, true],
      ];
      amt.forEach(([label, value, strong], i) => {
        const cx = margin + (i * innerW) / 3;
        ctx.textAlign = "left";
        ctx.font = `600 12px ${FONT}`;
        ctx.fillStyle = C.accent;
        ctx.fillText(label, cx + 4, ay + 18);
        ctx.font = `${strong ? 700 : 400} ${strong ? 22 : 17}px ${FONT}`;
        ctx.fillStyle = strong ? C.accent : C.ink;
        ctx.fillText(value, cx + 4, ay + 44);
      });
      ctx.fillStyle = C.line;
      ctx.fillRect(margin, ay + 62, innerW, 1);
      // 收款文字
      ctx.textAlign = "left";
      ctx.fillStyle = C.ink;
      ctx.font = `400 16px ${FONT}`;
      ctx.fillText(
        fit(ctx, `茲收到 ${p.name} 君 ${sheet.year} 年度員工旅遊自付款 新台幣 ${toChineseUpper(p.payable)} 元整。`, innerW),
        margin,
        ay + 90,
      );
      // 付款日期 / 方式
      const dy = ay + 122;
      ctx.font = `400 15px ${FONT}`;
      ctx.fillStyle = C.ink;
      ctx.fillText("付款日期　　　　年　　　月　　　日", margin, dy);
      ctx.fillText("付款方式", margin + 330, dy);
      box(ctx, margin + 400, dy - 9);
      ctx.fillText("現金", margin + 424, dy);
      box(ctx, margin + 480, dy - 9);
      ctx.fillText("轉帳", margin + 504, dy);
      // 簽名
      const sy = dy + 56;
      ctx.fillStyle = C.line;
      if (part.stub) {
        ctx.fillRect(margin, sy + 22, 300, 1);
        ctx.fillRect(margin + 360, sy + 22, innerW - 360, 1);
        ctx.fillStyle = C.sub;
        ctx.font = `400 13px ${FONT}`;
        ctx.fillText("繳款人（員工）簽名", margin, sy + 42);
        ctx.fillText("收款經手人簽章", margin + 360, sy + 42);
      } else {
        ctx.fillRect(margin + 360, sy + 22, innerW - 360, 1);
        ctx.fillStyle = C.sub;
        ctx.font = `400 13px ${FONT}`;
        ctx.fillText("收款經手人簽章", margin + 360, sy + 42);
        ctx.fillText("本收據請妥善保管。", margin, sy + 42);
      }
      ctx.font = `400 13px ${FONT}`;
      ctx.fillStyle = C.sub;
      ctx.textAlign = "left";
      wrapText(ctx, SIGNUP_NOTE, margin, sy + 74, innerW, 20);
    });
    // 裁切線
    const cutY = margin + halfH + 4;
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(margin, cutY);
    ctx.lineTo(W - margin, cutY);
    ctx.stroke();
    ctx.restore();
    ctx.font = `400 15px ${FONT}`;
    ctx.fillStyle = C.sub;
    ctx.textAlign = "left";
    ctx.fillStyle = C.paper;
    ctx.fillRect(margin + 20, cutY - 10, 28, 20);
    ctx.fillStyle = C.sub;
    ctx.fillText("✂", margin + 24, cutY);
    return canvas;
  });
}

/** 把一份表單排成 A4 頁面（可能多頁） */
export function renderSheet(sheet: Sheet): HTMLCanvasElement[] {
  if (sheet.kind === "installment") return renderInstallmentPages(sheet);
  if (sheet.kind === "receipt") return renderReceiptPages(sheet);
  return renderTablePages(sheet.spec);
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("無法產生圖片"))), "image/png"),
  );
}


/** 把多頁 A4 canvas 組成一份 PDF（每頁一張 JPEG，不需要額外套件） */
export async function canvasesToPdf(canvases: HTMLCanvasElement[]): Promise<Blob> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let pos = 0;
  const push = (b: Uint8Array | string) => {
    const u = typeof b === "string" ? enc.encode(b) : b;
    parts.push(u);
    pos += u.length;
  };
  const obj = (id: number, body: Uint8Array | string, pre = "", post = "") => {
    offsets[id] = pos;
    push(`${id} 0 obj\n${pre}`);
    push(body);
    push(`${post}\nendobj\n`);
  };
  push("%PDF-1.4\n");
  const n = canvases.length;
  // 物件編號：1 Catalog、2 Pages、之後每頁 3 個（Page、Content、Image）
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Count ${n} /Kids [${canvases.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`);
  canvases.forEach((c, i) => {
    const base = 3 + i * 3;
    const landscape = c.width > c.height;
    const pw = landscape ? 841.89 : 595.28;
    const ph = landscape ? 595.28 : 841.89;
    const b64 = c.toDataURL("image/jpeg", 0.92).split(",")[1];
    const bin = atob(b64);
    const jpg = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) jpg[k] = bin.charCodeAt(k);
    obj(base, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Contents ${base + 1} 0 R /Resources << /XObject << /Im0 ${base + 2} 0 R >> >> >>`);
    const content = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
    obj(base + 1, content, `<< /Length ${content.length} >>\nstream\n`, "\nendstream");
    obj(base + 2, jpg, `<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`, "\nendstream");
  });
  const total = 3 + n * 3;
  const xref = pos;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let id = 1; id < total; id++) push(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}

/** 用隱藏的 iframe 列印（A4，每頁一張圖），不離開目前頁面 */
export function printImages(dataUrls: string[], orientation: "landscape" | "portrait"): void {
  const frame = document.createElement("iframe");
  frame.setAttribute("data-print-frame", "");
  Object.assign(frame.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>列印</title><style>@page{size:A4 ${orientation};margin:0}html,body{margin:0;background:#e9e6da;-webkit-print-color-adjust:exact;print-color-adjust:exact}img{width:100%;display:block;page-break-after:always;break-after:page}img:last-child{page-break-after:auto;break-after:auto}</style></head><body>${dataUrls.map((u, i) => `<img class="p" id="p${i}" src="${u}">`).join("")}</body></html>`,
  );
  doc.close();
  const imgs = Array.from(doc.querySelectorAll("img"));
  let pending = imgs.filter((i) => !i.complete).length;
  const go = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 60_000);
  };
  if (pending === 0) go();
  else imgs.forEach((i) => { if (!i.complete) i.onload = () => { if (--pending === 0) go(); }; });
}
