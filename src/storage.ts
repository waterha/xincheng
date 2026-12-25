import { get, update } from "idb-keyval";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Library } from "./model";

export const desktop = isTauri();
const key = "xincheng-v1";
type Stored = { lib: Library; revision: string };

export async function loadLibrary(): Promise<Stored | undefined> {
  if (!desktop) return get<Stored>(key);
  const data = await invoke<string | null>("load_library");
  if (data === null) return;
  const saved = JSON.parse(data);
  if (!saved?.revision || !Array.isArray(saved.lib?.books))
    throw Error("书库格式错误");
  return saved;
}

export async function saveLibrary(previous: string, next: Stored) {
  if (desktop) {
    const saved = await invoke<boolean>("save_library", {
      previous,
      data: JSON.stringify(next),
    });
    if (!saved) throw Error("conflict");
    return;
  }
  await update<Stored>(key, (stored) => {
    if ((stored?.revision ?? "") !== previous) throw Error("conflict");
    return next;
  });
}

export function beforeClose(save: () => Promise<boolean>) {
  if (!desktop) return;
  let closing = false;
  const listener = getCurrentWindow().onCloseRequested(async (event) => {
    if (closing) {
      event.preventDefault();
      return;
    }
    closing = true;
    try {
      if (
        !(await save()) &&
        !confirm("书库保存失败，强制退出会丢失未保存的修改。仍要退出吗？")
      ) {
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
      alert("保存失败，请先导出书稿备份。");
    } finally {
      closing = false;
    }
  });
  return () => {
    void listener.then((off) => off());
  };
}
