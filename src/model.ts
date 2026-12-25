import {
  character,
  characterReady,
  migrateCharacter,
  type Character,
} from "./characters.ts";
export const steps = ["设定", "大纲", "规划", "正文", "完结"];
export const checks = [
  "主线冲突已有结局",
  "角色的选择与命运已交代",
  "伏笔与支线已回收",
  "全文已通读校对",
];
import { readTags, type Tags } from "./genres.ts";
export type Item = { id: string; title: string; summary: string };
export type Chapter = Item & {
  // Desktop shelf only. The editor and exports always load the full chapter.
  savedChars?: number;
  body: string;
  memo?: string;
  review?: string;
  checked: boolean;
  versions: { date: number; body: string }[];
};
export type Volume = Item & {
  chapters: Chapter[];
  legacyNotes?: string;
  unassigned?: boolean;
};
export type Book = {
  importedText?: boolean;
  id: string;
  title: string;
  genre: string;
  tags?: Tags;
  cover: number;
  created: number;
  modified: number;
  blurb: string;
  rules: string;
  world: string;
  background: string;
  cast: Character[];
  // Preserve legacy synopsis text in exported copies of existing books.
  outline?: string;
  volumes: Volume[];
  ending: string;
  tasks: boolean[];
  done: boolean;
  trash: boolean;
  step: number;
  volume: string;
  chapter: string;
};
export type Note = { id: string; title: string; body: string };
export type Library = {
  ai?: import("./writing").AIConfig;
  books: Book[];
  notes: Note[];
  goal: number;
  log: Record<string, number>;
  size: number;
  endpoint: string;
  model: string;
};
export const uid = () => crypto.randomUUID();
export const item = (title = "", summary = ""): Item => ({
  id: uid(),
  title,
  summary,
});
export const chapter = (title = "", body = ""): Chapter => ({
  ...item(title),
  body,
  checked: false,
  versions: [],
});
export function snapshot(c: Chapter) {
  if (!c.body.trim() || c.versions[0]?.body === c.body) return;
  c.versions.unshift({ body: c.body, date: Date.now() });
  c.versions.length = Math.min(c.versions.length, 10);
}
export const volume = (title = "", summary = ""): Volume => ({
  ...item(title, summary),
  chapters: [],
});
// Collapse pre-v2 groups without changing chapter IDs, order, or manuscript text.
export function migrateBook(b: Book) {
  b.blurb ??= "";
  b.cast = b.cast.map(migrateCharacter);
  for (const v of b.volumes) {
    if (Array.isArray(v.chapters)) continue;
    const old = v as Volume & { arcs: (Item & { chapters: Chapter[] })[] };
    if (!Array.isArray(old.arcs)) throw Error("缺少卷内章节");
    v.chapters = old.arcs.flatMap((group) => {
      if (!Array.isArray(group.chapters)) throw Error("缺少章节");
      for (const c of group.chapters) c.versions ??= [];
      return group.chapters;
    });
    v.legacyNotes = old.arcs
      .map((group) => [group.title, group.summary].filter(Boolean).join("："))
      .filter(Boolean)
      .join("\n\n");
    Reflect.deleteProperty(v, "arcs");
  }
  Reflect.deleteProperty(b, "arc");
  return b;
}
export function book(title: string, genre: string, cover: number): Book {
  return {
    id: uid(),
    title,
    genre,
    cover,
    created: Date.now(),
    modified: Date.now(),
    blurb: "",
    rules: "",
    world: "",
    background: "",
    cast: [],
    volumes: [],
    ending: "",
    tasks: checks.map(() => false),
    done: false,
    trash: false,
    step: 0,
    volume: "",
    chapter: "",
  };
}
export const chars = (s: string) => s.replace(/\s/g, "").length;
export const chapters = (b: Book) => b.volumes.flatMap((v) => v.chapters);
export const words = (b: Book) =>
  chapters(b).reduce((n, c) => n + (c.savedChars ?? chars(c.body)), 0);
export const fmt = (n: number) => n.toLocaleString("en-US");
export function day(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function ago(t: number) {
  const min = Math.floor((Date.now() - t) / 60000);
  return min < 1
    ? "刚刚"
    : min < 60
      ? min + " 分钟前"
      : min < 1440
        ? Math.floor(min / 60) + " 小时前"
        : min < 10080
          ? Math.floor(min / 1440) + " 天前"
          : day(new Date(t));
}
export function num(n: number): string {
  const digits = "零一二三四五六七八九";
  return n < 10
    ? digits[n]
    : n < 100
      ? (n < 20 ? "" : digits[Math.floor(n / 10)]) +
        "十" +
        (digits[n % 10] || "").replace("零", "")
      : String(n);
}
export const label = (index: number, unit: string, title: string) =>
  "第" + num(index + 1) + unit + (title ? " " + title : "");
export function current(b: Book) {
  const v = b.volumes.find((v) => v.id === b.volume) ?? b.volumes[0];
  const c = v?.chapters.find((c) => c.id === b.chapter) ?? v?.chapters[0];
  return { v, c };
}
export const described = (item: Item) =>
  !!item.title.trim() && !!item.summary.trim();
export const volumeLabel = (b: Book, v: Volume) =>
  v.unassigned
    ? "待分卷章节"
    : label(b.volumes.filter((x) => !x.unassigned).indexOf(v), "卷", v.title);
export function unassignedVolume(b: Book) {
  let pending = b.volumes.find((v) => v.unassigned);
  if (!pending) {
    pending = { ...volume("待分卷章节"), unassigned: true };
    b.volumes.push(pending);
  }
  return pending;
}
export const planned = (v: Volume) =>
  v.chapters.length > 0 && v.chapters.every(described);
export function firstNumber(book: Book, v: Volume) {
  const index = book.volumes.indexOf(v);
  if (index < 0) throw Error("分卷不存在");
  return (
    1 +
    book.volumes.slice(0, index).reduce((sum, x) => sum + x.chapters.length, 0)
  );
}
// Derive access from the current manuscript so deletions, reordering and restored
// backups cannot leave stale completion flags behind.
export function workflow(b: Book) {
  // Existing manuscripts can be edited without inventing missing story notes.
  // The five-stage gate still applies to books created in the app.
  if (
    b.importedText &&
    chapters(b).length &&
    b.volumes.every((v) => v.chapters.length)
  )
    return b.volumes.some((v) => v.unassigned)
      ? { limit: 2, hint: "请先将待分卷章节划入分卷" }
      : completion(b);
  return planning(b);
}
function planning(b: Book) {
  const missing = [
    (!b.genre.trim() || b.genre.trim() === "未分类") && "类型",
    !b.rules.trim() && "全局写作要求",
    !b.world.trim() && "世界观",
    !b.background.trim() && "故事背景",
    (!b.cast.length || !b.cast.every(characterReady)) && "角色姓名、身份和性别",
  ].filter(Boolean);
  if (missing.length) return { limit: 0, hint: "请补充" + missing.join("、") };
  if (!b.volumes.length)
    return {
      limit: 2,
      hint: "可以先写分卷大纲，也可以先规划章节，之后按章节范围划分卷。",
    };
  if (b.volumes.some((v) => v.unassigned && v.chapters.length))
    return { limit: 2, hint: "请在大纲页将待分卷章节划入分卷，再进入正文。" };
  const volumes = b.volumes.filter((v) => !v.unassigned);
  if (!volumes.length)
    return {
      limit: 2,
      hint: "可以先规划章节，之后在大纲页划分卷并填写本卷走向。",
    };
  const unfinished = volumes.findIndex((v) => !described(v));
  if (unfinished >= 0)
    return {
      limit: 2,
      hint: "请补全" + label(unfinished, "卷", "") + "的卷名和走向",
    };
  const remaining = volumes.filter((v) => !planned(v)).length;
  if (remaining)
    return {
      limit: 2,
      hint:
        "还有 " +
        remaining +
        " 卷待规划。每卷至少一章，请补全章节名和章节大纲。",
    };
  return completion(b);
}
function completion(b: Book) {
  const incomplete = chapters(b).findIndex(
    (c) => !(c.savedChars ?? c.body.trim()),
  );
  if (incomplete !== -1)
    return {
      limit: 3,
      hint: label(incomplete, "章", "") + " 还缺正文。所有章节都需要写入正文",
    };
  return { limit: 4, hint: "" };
}
export function resumeStep(b: Book) {
  return Math.min(b.done ? 4 : b.step, workflow(b).limit);
}
export function manuscript(b: Book) {
  const parts = ["《" + b.title + "》"];
  let i = 0;
  b.volumes.forEach((v, vi) => {
    parts.push(volumeLabel(b, v));
    v.chapters.forEach((c) => parts.push(label(i++, "章", c.title), c.body));
  });
  return parts.join("\n\n");
}
export function download(name: string, content: string) {
  const url = URL.createObjectURL(
    new Blob([content], { type: "text/plain;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name.replace(/[\\/:*?"<>|]/g, "_");
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export const backup = (b: Book) =>
  download(
    b.title + ".json",
    JSON.stringify({ format: "xincheng-2", book: b }, null, 2),
  );
// Import only the known fields and regenerate ids so backups open as independent copies.
export function restore(text: string) {
  const data = JSON.parse(text);
  if (!["xincheng-1", "xincheng-2"].includes(data?.format)) throw Error();
  function read<T extends object>(sample: T, obj: Record<string, unknown>) {
    for (const [k, val] of Object.entries(sample)) {
      if (k === "id" || Array.isArray(val)) continue;
      if (typeof obj[k] !== typeof val) throw Error();
      Object.assign(sample, { [k]: obj[k] });
    }
    return sample;
  }
  const src = migrateBook(data.book);
  const b = read(book("", "", 0), data.book);
  if (
    !b.title.trim() ||
    !Number.isInteger(b.cover) ||
    b.cover < 0 ||
    b.cover > 5 ||
    !steps[b.step] ||
    !Number.isInteger(b.step)
  )
    throw Error();
  if (src.importedText === true) b.importedText = true;
  if (src.tags !== undefined) b.tags = readTags(src.tags);
  if (typeof src.outline === "string") b.outline = src.outline;
  b.tasks = checks.map((_, i) => src.tasks[i] === true);
  b.cast = src.cast.map((x) => read(character(), x));
  b.volumes = src.volumes.map((x) => {
    const v = read(volume(), x);
    if (x.unassigned === true) v.unassigned = true;
    if (x.id === src.volume) b.volume = v.id;
    if (typeof x.legacyNotes === "string") v.legacyNotes = x.legacyNotes;
    v.chapters = x.chapters.map((z) => {
      const c = read(chapter(), z);
      if (typeof z.memo === "string") c.memo = z.memo;
      if (typeof z.review === "string") c.review = z.review;
      c.versions = (z.versions ?? [])
        .slice(0, 10)
        .map((entry) => read({ body: "", date: 0 }, entry));
      if (z.id === src.chapter) b.chapter = c.id;
      return c;
    });
    return v;
  });
  b.trash = false;
  b.modified = Date.now();
  return b;
}
