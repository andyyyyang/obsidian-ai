"use client";
import { useEffect } from "react";

let locks = 0;
let previous = "";

/** 鎖住背景捲動。用計數處理多個浮層同時開啟 / 關閉的情況，避免還原成錯誤的值。 */
export function useBodyScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    if (locks === 0) {
      previous = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    locks += 1;
    return () => {
      locks -= 1;
      if (locks === 0) document.body.style.overflow = previous;
    };
  }, [active]);
}
