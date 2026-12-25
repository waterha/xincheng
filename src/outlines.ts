import { chapter, firstNumber, type Book, type Volume } from "./model.ts";
import { compose, type AIConfig } from "./writing.ts";
export type Range = { start: number; end: number; length: number };
export type Outline = { title: string; summary: string };
export function inspectRange(book: Book, v: Volume, r: Range) {
  const first = firstNumber(book, v),
    next = first + v.chapters.length;
  const count = r.end - r.start + 1;
  const gap = Math.max(0, r.start - next);
  const added = Math.max(0, r.end - next + 1);
  const overlap = v.chapters
    .slice(Math.max(0, r.start - first), Math.max(0, r.end - first + 1))
    .filter((c) => c.title || c.summary || c.body).length;
  const shifts =
    added > 0 &&
    book.volumes
      .slice(book.volumes.indexOf(v) + 1)
      .some((x) => x.chapters.length);
  let error = "";
  if (
    ![r.start, r.end, r.length].every((n) => Number.isSafeInteger(n) && n > 0)
  )
    error = "章号和每章字数都要填写正整数。";
  else if (r.start < first)
    error = "本卷从第 " + first + " 章开始，请调整起始章号。";
  else if (r.end < r.start) error = "结束章号不能早于起始章号。";
  else if (gap > 1000)
    error = "将产生超过 1,000 个空章节，请缩小与已有章节的间隔。";
  return { first, count, gap, overlap, shifts, error };
}
export function batchSize(length: number) {
  return Math.max(1, Math.min(10, Math.floor(4000 / length)));
}
export function outlineRequest(
  cfg: AIConfig,
  book: Book,
  v: Volume,
  range: Range,
  ready: Outline[],
  prompt: string,
) {
  const start = range.start + ready.length;
  const end = Math.min(range.end, start + batchSize(range.length) - 1);
  const previous = ready
    .slice(-3)
    .map((x, i, list) => [start - list.length + i, x.title, x.summary]);
  const request = compose(
    cfg,
    {
      task: "batch",
      field: "章节名和章节大纲",
      value: "",
      book: { ...book, volume: v.id },
      range: { ...range, start, end },
      extra:
        "本卷总生成范围为第 " +
        range.start +
        " 章至第 " +
        range.end +
        " 章。以当前批次为准，衔接前后章节。" +
        (previous.length
          ? "前一批生成的章节：" + JSON.stringify(previous)
          : ""),
    },
    prompt,
  );
  return { ...request, start, end };
}
export function applyOutlines(
  book: Book,
  v: Volume,
  range: Range,
  drafts: Outline[],
) {
  const { first, count, error } = inspectRange(book, v, range);
  if (
    error ||
    drafts.length !== count ||
    drafts.some((x) => !x.title.trim() || !x.summary.trim())
  )
    throw Error(error || "请补全每一章的章节名和大纲。");
  const offset = range.start - first;
  while (v.chapters.length < offset + count) v.chapters.push(chapter());
  drafts.forEach((x, i) => {
    const target = v.chapters[offset + i];
    target.title = x.title.trim();
    target.summary = x.summary.trim();
  });
  return v.chapters[offset];
}
