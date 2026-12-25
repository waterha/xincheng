import { get, update } from "idb-keyval";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  chapters,
  migrateBook,
  restore,
  uid,
  type Book,
  type Library,
} from "./model";
import { linkFor, textBook, type FolderLink, type Source } from "./folderBook";
import { attachText, prepareSave } from "./manuscripts";
import { setNetworkProxy } from "./api";

export const desktop = isTauri();
const key = "xincheng-v1";
type Stored = { lib: Library; revision: string };
const decoder = new TextDecoder("utf-8", { fatal: true });

async function readJson(command: string, args?: Record<string, unknown>) {
  const bytes = await invoke<ArrayBuffer>(command, args);
  return JSON.parse(decoder.decode(bytes));
}

type Project = {
  path: string;
  revision: string;
  change: number;
  written: number;
};
const projects = new WeakMap<Book, Project>();
export const unavailable: FolderLink[] = [];
export const folderOf = (book: Book) => projects.get(book)?.path;
export const pickFolder = (creating: boolean) =>
  invoke<string | null>("pick_folder", { creating });
export const showFolder = (path: string) =>
  invoke<void>("show_folder", { path });

function index(saved: Stored) {
  if (
    typeof saved?.revision !== "string" ||
    !saved.revision ||
    !Array.isArray(saved.lib?.books)
  )
    throw Error("书库格式错误");
  for (const b of saved.lib.books) {
    for (const v of b.volumes)
      for (const c of v.chapters ?? []) {
        if (!Number.isSafeInteger(c.savedChars) || c.savedChars! < 0)
          throw Error("章节索引错误");
        c.body = "";
        c.versions = [];
      }
    migrateBook(b);
  }
}

// Track edits independently of the global shelf. A save may finish after
// another edit, so acknowledge only the exact counter sent to Rust.
export function markChanged(b?: Book) {
  const project = b && projects.get(b);
  if (project) project.change++;
}
function register(b: Book, path: string, revision: string) {
  projects.set(b, { path, revision, change: 0, written: 0 });
  const i = unavailable.findIndex((x) => x.id === b.id);
  if (i !== -1) unavailable.splice(i, 1);
}
export async function createFolder(b: Book, path: string, name: string | null) {
  const revision = uid();
  const patch = prepareSave({ lib: { books: [b] }, revision }, true);
  const root = await invoke<string>("create_project", {
    path,
    name,
    data: patch.data,
  });
  patch.committed();
  register(b, root, revision);
}
export async function readBookFolder(path: string, link?: FolderLink) {
  const saved = await readJson("read_folder", { path, allowImport: !link });
  if (Array.isArray(saved)) {
    if (link) throw Error("缺少书籍数据");
    return textBook(path, saved as Source[]);
  }
  index(saved);
  const b: Book = saved.lib.books[0];
  if (
    saved.lib.books.length !== 1 ||
    !b?.id ||
    typeof b.id !== "string" ||
    (link && link.id !== b.id)
  )
    throw Error("文件夹中的书籍与书架记录不匹配");
  // Use the same schema validation as a backup, retaining the real IDs for lazy loading.
  restore(JSON.stringify({ format: "xincheng-2", book: b }));
  if (new Set(chapters(b).map((c) => c.id)).size !== chapters(b).length)
    throw Error("章节编号重复");
  b.trash = link?.trash ?? false;
  register(b, path, saved.revision);
  return b;
}
export async function loadLibrary(): Promise<Stored | undefined> {
  if (!desktop) {
    const saved = await get<Stored>(key);
    setNetworkProxy(saved?.lib?.ai?.proxy);
    return saved;
  }
  const saved = await readJson("load_library");
  if (saved === null) return;
  index(saved);
  const links: FolderLink[] = saved.lib.folders ?? [];
  delete saved.lib.folders;
  for (const link of links) {
    try {
      const b = await readBookFolder(link.path, link);
      if (!saved.lib.books.some((x: Book) => x.id === b.id))
        saved.lib.books.push(b);
    } catch {
      unavailable.push(link);
    }
  }
  setNetworkProxy(saved.lib.ai?.proxy);
  return saved;
}

export async function loadManuscript(book: Book, revision: string) {
  const project = projects.get(book);
  attachText(
    book,
    await readJson("load_manuscript", {
      id: book.id,
      path: project?.path ?? null,
      revision: project?.revision ?? revision,
    }),
  );
}
async function write(previous: string, data: string, path: string | null) {
  if (!(await invoke<boolean>("save_library", { previous, data, path })))
    throw Error("conflict");
}
export async function saveLibrary(previous: string, next: Stored) {
  if (desktop) {
    const folders = [...unavailable];
    const books: Book[] = [];
    // Snapshot all patches before the first await. Only changed projects touch disk.
    const updates = [];
    for (const b of next.lib.books) {
      const project = projects.get(b);
      if (!project) {
        books.push(b);
        continue;
      }
      folders.push(linkFor(b, project.path));
      if (project.change === project.written) continue;
      const revision = uid();
      const patch = prepareSave({
        lib: { books: [{ ...b, trash: false }] },
        revision,
      });
      updates.push({ project, patch, change: project.change, revision });
    }
    const patch = prepareSave({
      lib: { ...next.lib, books, folders },
      revision: next.revision,
    });
    for (const { project, patch, change, revision } of updates) {
      await write(project.revision, patch.data, project.path);
      patch.committed();
      project.revision = revision;
      project.written = change;
    }
    await write(previous, patch.data, null);
    patch.committed();
    setNetworkProxy(next.lib.ai?.proxy);
    return;
  }
  await update<Stored>(key, (stored) => {
    if ((stored?.revision ?? "") !== previous) throw Error("conflict");
    return next;
  });
  setNetworkProxy(next.lib.ai?.proxy);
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
