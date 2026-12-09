"use client";
import { type RefObject, useEffect, useRef } from "react";

/**
 * 在「所有指定元素」之外按下時觸發 callback（浮層 / 下拉選單點外面關閉）。
 * 可傳多個 ref：浮層經 portal 掛到 body 後，觸發按鈕與浮層本身是兩個獨立節點，兩者都算「內部」。
 * 用 pointerdown，滑鼠 / 觸控 / 手寫筆行為一致。
 */
export function useOutsideClick(
  refs: RefObject<HTMLElement | null> | RefObject<HTMLElement | null>[],
  onOutsideClick: () => void,
  enabled: boolean = true,
) {
  const callbackRef = useRef(onOutsideClick);
  callbackRef.current = onOutsideClick;
  const refsRef = useRef(refs);
  refsRef.current = refs;

  useEffect(() => {
    if (!enabled) return;
    function handler(e: PointerEvent) {
      const list = Array.isArray(refsRef.current) ? refsRef.current : [refsRef.current];
      const target = e.target as Node;
      if (list.some((r) => r.current?.contains(target))) return;
      callbackRef.current();
    }
    document.addEventListener("pointerdown", handler);
    return () => document.removeEventListener("pointerdown", handler);
  }, [enabled]);
}
