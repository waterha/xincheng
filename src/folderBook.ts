import { book, chapter, volume, type Book } from "./model.ts";

export type Source = { volume: string; title: string; body: string };
const collator = new Intl.Collator("zh-CN", { numeric: true });
function rank(name: string) {
  const m = name.match(
    /^(?:第\s*)?([零〇一二两三四五六七八九十百千万\d]+)(?=\s*[章节卷回篇部集])/,
  );
  if (!m) return name;
  let n = 0,
    group = 0,
    digit = 0;
  for (const char of m[1].replaceAll("两", "二").replaceAll("〇", "零")) {
    const value = "零一二三四五六七八九".indexOf(char);
    const unit = [10, 100, 1000, 10000]["十百千万".indexOf(char)];
    if (!unit) digit = digit * 10 + (value < 0 ? Number(char) : value);
    else if (unit === 10000) {
      n = (group + digit || 1) * unit;
      group = digit = 0;
    } else {
      group += (digit || 1) * unit;
      digit = 0;
    }
  }
  return String(n + group + digit) + name.slice(m[0].length);
}

export function textBook(path: string, files: Source[]) {
  if (!files.length) throw Error("文件夹中没有可导入的章节");
  const b = book(
    path.split(/[\\/]/).filter(Boolean).pop() || "导入书稿",
    "",
    3,
  );
  const groups = new Map<string, Source[]>();
  for (const file of files) {
    if (!groups.has(file.volume)) groups.set(file.volume, []);
    groups.get(file.volume)!.push(file);
  }
  const compare = (a: string, b: string) =>
    collator.compare(rank(a), rank(b)) || collator.compare(a, b);
  b.volumes = [...groups.keys()].sort(compare).map((name) => {
    const v = volume(name || (groups.size > 1 ? "卷首" : "正文"));
    v.chapters = groups
      .get(name)!
      .sort((a, b) => compare(a.title, b.title))
      .map((row) => chapter(row.title, row.body));
    return v;
  });
  b.volume = b.volumes[0].id;
  b.chapter = b.volumes[0].chapters[0].id;
  b.importedText = true;
  b.step = 3;
  return b;
}

export function folderName(title: string) {
  const clean = title
    .trim()
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")
    .replace(/[. ]+$/g, "");
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(clean)
    ? "_" + clean
    : clean;
}

export type FolderLink = {
  path: string;
  id: string;
  title: string;
  trash: boolean;
};
export function linkFor(b: Book, path: string): FolderLink {
  return { id: b.id, title: b.title, path, trash: b.trash };
}
