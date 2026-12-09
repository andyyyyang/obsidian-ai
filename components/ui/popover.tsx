"use client";
import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { useOutsideClick } from "@/lib/hooks/use-outside-click";

/**
 * Popover — 錨定在觸發元素旁的浮層（下拉選單、小型編輯框）
 *
 * 浮層經 portal 掛到 body、用 position:fixed 依觸發元素的實際位置定位：
 * 不會被祖先的 overflow:hidden 裁掉，也不受祖先 backdrop-filter / transform
 * 形成的 containing block 影響（全站的 glass 卡片都有 backdrop-filter）。
 *
 * 定位規則（computePlacement）：
 * - 水平依 align 對齊觸發元素，並夾在視窗內
 * - 垂直優先放下方；下方放不下就選空間較大的一側
 * - 高度不夠時限制 max-height，內容在浮層內捲動
 * - 視窗縮放、任何祖先捲動、內容尺寸改變時重新計算
 */

type PopoverAlign = "start" | "center" | "end";

const GAP = 4; // 與觸發元素的距離
const PAD = 8; // 與視窗邊緣的最小距離
const MIN_HEIGHT = 120;

type Placement = {
  left: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
};

export function computePlacement(args: {
  anchor: DOMRect;
  panelWidth: number;
  panelHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  align: PopoverAlign;
}): Placement {
  const { anchor, panelWidth, panelHeight, viewportWidth, viewportHeight, align } = args;

  let left =
    align === "end" ? anchor.right - panelWidth : align === "center" ? anchor.left + anchor.width / 2 - panelWidth / 2 : anchor.left;
  left = Math.max(PAD, Math.min(left, viewportWidth - PAD - panelWidth));

  const below = viewportHeight - anchor.bottom - GAP - PAD;
  const above = anchor.top - GAP - PAD;
  const placeBelow = panelHeight <= below || below >= above;
  const space = Math.max(MIN_HEIGHT, placeBelow ? below : above);

  return placeBelow
    ? { left, top: anchor.bottom + GAP, maxHeight: space }
    : { left, bottom: viewportHeight - anchor.top + GAP, maxHeight: space };
}

export function Popover({
  open,
  onClose,
  trigger,
  children,
  align = "start",
  className,
  width = "15rem",
}: {
  open: boolean;
  onClose: () => void;
  trigger: React.ReactNode;
  children: React.ReactNode;
  align?: PopoverAlign;
  className?: string;
  /** CSS width（例如 "15rem"）；視窗太窄時自動縮到不超出畫面 */
  width?: string;
}) {
  const anchorRef = React.useRef<HTMLDivElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = React.useState<Placement | null>(null);

  // 只有開啟時才掛 portal，避免 SSR 碰到 document
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  useOutsideClick([anchorRef, panelRef], onClose, open);

  React.useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const update = React.useCallback(() => {
    const anchor = anchorRef.current;
    const panel = panelRef.current;
    if (!anchor || !panel) return;
    // 量「不受 max-height 限制」的自然高度，才能判斷放不放得下
    const prev = panel.style.maxHeight;
    panel.style.maxHeight = "none";
    const panelHeight = panel.scrollHeight;
    panel.style.maxHeight = prev;
    const next = computePlacement({
      anchor: anchor.getBoundingClientRect(),
      panelWidth: panel.offsetWidth,
      panelHeight,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      align,
    });
    // 位置沒變就不更新，避免 ResizeObserver ↔ setState 互相觸發
    setPlacement((prev) =>
      prev && prev.left === next.left && prev.top === next.top && prev.bottom === next.bottom && prev.maxHeight === next.maxHeight
        ? prev
        : next,
    );
  }, [align]);

  React.useLayoutEffect(() => {
    if (!open || !mounted) {
      setPlacement(null);
      return;
    }
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    const ro = new ResizeObserver(update);
    if (panelRef.current) ro.observe(panelRef.current);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      ro.disconnect();
    };
  }, [open, mounted, update]);

  return (
    <div ref={anchorRef} className="relative inline-block">
      {trigger}
      {open &&
        mounted &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              width: `min(${width}, calc(100vw - ${PAD * 2}px))`,
              left: placement?.left ?? 0,
              top: placement?.top,
              bottom: placement?.bottom,
              maxHeight: placement?.maxHeight,
              // 量測完成前先隱藏，避免閃到左上角
              visibility: placement ? "visible" : "hidden",
            }}
            className={cn(
              // 浮在任意內容上方，背景要近乎不透明，否則底下的文字會透出來
              "glass-strong !bg-white/95 dark:!bg-slate-900/95 z-[60] overflow-y-auto overscroll-contain rounded-2xl p-3 shadow-xl",
              className,
            )}
          >
            {children}
          </div>,
          document.body,
        )}
    </div>
  );
}
