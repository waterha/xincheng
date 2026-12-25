import { get, update } from "idb-keyval";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Book, Library } from "./model";
import { attachText, prepareSave } from "./manuscripts";

export const desktop = isTauri();
const key = "xincheng-v1";
type Stored = { lib: Library; revision: string };
const decoder = new TextDecoder("utf-8", { fatal: true });

async function readJson(command: string, args?: Record<string, string>) {
  const bytes = await invoke<ArrayBuffer>(command, args);
  return JSON.parse(decoder.decode(bytes));
}

export async function loadLibrary(): Promise<Stored | undefined> {
  if (!desktop) return get<Stored>(key);
  const saved = await readJson("load_library");
  if (saved === null) return;
  if (!saved?.revision || !Array.isArray(saved.lib?.books))
    throw Error("书库格式错误");
  for (const book of saved.lib.books)
    for (const volume of book.volumes)
      for (const chapter of volume.chapters ?? []) {
        if (!Number.isSafeInteger(chapter.savedChars) || chapter.savedChars < 0)
          throw Error("章节索引错误");
        chapter.body = "";
        chapter.versions = [];
      }
  return saved;
}

export async function loadManuscript(book: Book, revision: string) {
  attachText(
    book,
    await readJson("load_manuscript", { id: book.id, revision }),
  );
}

export async function saveLibrary(previous: string, next: Stored) {
  if (desktop) {
    const patch = prepareSave(next);
    const saved = await invoke<boolean>("save_library", {
      previous,
      data: patch.data,
    });
    if (!saved) throw Error("conflict");
    patch.committed();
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
