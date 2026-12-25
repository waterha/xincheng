export const steps = ["设定", "大纲", "规划", "正文", "完结"];
export const checks = [
  "主线冲突已有结局",
  "角色的选择与命运已交代",
  "伏笔与支线已回收",
  "全文已通读校对",
];
export const genres = [
  "玄幻",
  "仙侠",
  "武侠",
  "奇幻",
  "悬疑",
  "科幻",
  "都市",
  "言情",
  "青春",
  "历史",
  "现实",
  "其他",
];
export type Item = { id: string; title: string; summary: string };
export type Chapter = Item & {
  body: string;
  memo?: string;
  checked: boolean;
  versions: { date: number; body: string }[];
};
export type Arc = Item & { chapters: Chapter[] };
export type Volume = Item & { arcs: Arc[] };
export type Book = {
  id: string;
  title: string;
  genre: string;
  cover: number;
  created: number;
  modified: number;
  rules: string;
  world: string;
  background: string;
  cast: Item[];
  // Preserve legacy synopsis text in exported copies of existing books.
  outline?: string;
  volumes: Volume[];
  ending: string;
  tasks: boolean[];
  done: boolean;
  trash: boolean;
  step: number;
  volume: string;
  arc: string;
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
export const arc = (title = "", summary = ""): Arc => ({
  ...item(title, summary),
  chapters: [],
});
export const volume = (title = "", summary = ""): Volume => ({
  ...item(title, summary),
  arcs: [],
});
export function book(title: string, genre: string, cover: number): Book {
  return {
    id: uid(),
    title,
    genre,
    cover,
    created: Date.now(),
    modified: Date.now(),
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
    arc: "",
    chapter: "",
  };
}
export const chars = (s: string) => s.replace(/\s/g, "").length;
export const chapters = (b: Book) =>
  b.volumes.flatMap((v) => v.arcs.flatMap((a) => a.chapters));
export const words = (b: Book) =>
  chapters(b).reduce((n, c) => n + chars(c.body), 0);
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
  const a = v?.arcs.find((a) => a.id === b.arc) ?? v?.arcs[0];
  const c = a?.chapters.find((c) => c.id === b.chapter) ?? a?.chapters[0];
  return { v, a, c };
}
export const described = (item: Item) =>
  !!item.title.trim() && !!item.summary.trim();
export const planned = (v: Volume) =>
  v.arcs.length > 0 && v.arcs.every(arcPlanned);
export function arcPlanned(a: Arc) {
  return described(a) && a.chapters.length > 0 && a.chapters.every(described);
}

// Derive access from the current manuscript so deletions, reordering and restored
// backups cannot leave stale completion flags behind.
export function workflow(b: Book) {
  const missing = [
    (!b.genre.trim() || b.genre.trim() === "未分类") && "类型",
    !b.rules.trim() && "全局写作要求",
    !b.world.trim() && "世界观",
    !b.background.trim() && "故事背景",
    (!b.cast.length || !b.cast.every(described)) && "角色姓名与小传",
  ].filter(Boolean);
  if (missing.length) return { limit: 0, hint: "请补充" + missing.join("、") };
  if (!b.volumes.length)
    return { limit: 1, hint: "请新建分卷，填写卷名和本卷走向" };
  const unfinished = b.volumes.findIndex((v) => !described(v));
  if (unfinished >= 0)
    return {
      limit: 1,
      hint: "请补全" + label(unfinished, "卷", "") + "的卷名和走向",
    };
  const remaining = b.volumes.filter((v) => !planned(v)).length;
  if (remaining)
    return {
      limit: 2,
      hint:
        "还有 " +
        remaining +
        " 卷待规划。每卷至少一篇，每篇至少一章。请补全篇名、走向、章节标题与章节大纲",
    };
  for (const [i, v] of b.volumes.entries()) {
    for (const [j, a] of v.arcs.entries()) {
      if (!a.chapters.length || a.chapters.some((c) => !c.body.trim()))
        return {
          limit: 3,
          hint:
            label(i, "卷", "") +
            " · " +
            label(j, "篇", a.title) +
            " 还缺正文。每篇至少一章，所有章节都需要写入正文",
        };
    }
  }
  return { limit: 4, hint: "" };
}
export function resumeStep(b: Book) {
  return Math.min(b.done ? 4 : b.step, workflow(b).limit);
}
export function manuscript(b: Book) {
  const parts = ["《" + b.title + "》"];
  let i = 0;
  b.volumes.forEach((v, vi) => {
    parts.push(label(vi, "卷", v.title));
    v.arcs.forEach((a, ai) => {
      parts.push(label(ai, "篇", a.title));
      a.chapters.forEach((c) => parts.push(label(i++, "章", c.title), c.body));
    });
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
    JSON.stringify({ format: "xincheng-1", book: b }, null, 2),
  );
// Import only the known fields and regenerate ids so backups open as independent copies.
export function restore(text: string) {
  const data = JSON.parse(text);
  if (data?.format !== "xincheng-1") throw Error();
  function read<T extends object>(sample: T, obj: Record<string, unknown>) {
    for (const [k, val] of Object.entries(sample)) {
      if (k === "id" || Array.isArray(val)) continue;
      if (typeof obj[k] !== typeof val) throw Error();
      Object.assign(sample, { [k]: obj[k] });
    }
    return sample;
  }
  const src: Book = data.book;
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
  if (typeof src.outline === "string") b.outline = src.outline;
  b.tasks = checks.map((_, i) => src.tasks[i] === true);
  b.cast = src.cast.map((x) => read(item(), x));
  b.volumes = src.volumes.map((x) => {
    const v = read(volume(), x);
    if (x.id === src.volume) b.volume = v.id;
    v.arcs = x.arcs.map((y) => {
      const a = read(arc(), y);
      if (y.id === src.arc) b.arc = a.id;
      a.chapters = y.chapters.map((z) => {
        const c = read(chapter(), z);
        if (typeof z.memo === "string") c.memo = z.memo;
        c.versions = (z.versions ?? [])
          .slice(0, 10)
          .map((entry) => read({ body: "", date: 0 }, entry));
        if (z.id === src.chapter) b.chapter = c.id;
        return c;
      });
      return a;
    });
    return v;
  });
  b.trash = false;
  b.modified = Date.now();
  return b;
}
