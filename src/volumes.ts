import { volume, chapters, unassignedVolume, type Book } from "./model.ts";

export const assignedVolumes = (book: Book) =>
  book.volumes.filter((v) => !v.unassigned);

export function assignChapterRange(
  book: Book,
  start: number,
  end: number,
  number: number,
) {
  const all = chapters(book);
  if (
    ![start, end, number].every((n) => Number.isSafeInteger(n) && n > 0) ||
    end < start ||
    end > all.length
  )
    throw Error("请填写有效的起止章号和目标卷号，章节范围不能超出现有章节。");
  const volumes = assignedVolumes(book);
  while (volumes.length < number) volumes.push(volume());
  const chosen = all.slice(start - 1, end);
  const selected = new Set(chosen);
  const target = volumes[number - 1];
  const displaced = target.chapters.filter((c) => !selected.has(c));
  for (const entry of book.volumes)
    entry.chapters = entry.chapters.filter((c) => !selected.has(c));
  target.chapters = chosen;
  const pending = book.volumes.find((v) => v.unassigned);
  if (displaced.length) {
    const group = pending ?? unassignedVolume(book);
    group.chapters = [...new Set([...group.chapters, ...displaced])].sort(
      (a, b) => all.indexOf(a) - all.indexOf(b),
    );
  }
  book.volumes = [
    ...volumes,
    ...book.volumes.filter((v) => v.unassigned && v.chapters.length),
  ];
  const owner = book.volumes.find((v) =>
    v.chapters.some((c) => c.id === book.chapter),
  );
  book.volume = owner?.id ?? target.id;
  book.chapter = owner ? book.chapter : chosen[0].id;
  return target;
}

export type VolumeOutline = { title: string; summary: string };
export type VolumeRange = { start: number; end: number; length: number };

export function validVolumeRange(range: VolumeRange) {
  return (
    Number.isSafeInteger(range.start) &&
    range.start > 0 &&
    Number.isSafeInteger(range.end) &&
    range.end >= range.start &&
    Number.isSafeInteger(range.length) &&
    range.length >= 1000
  );
}

export function applyVolumeOutlines(
  book: Book,
  range: VolumeRange,
  drafts: VolumeOutline[],
) {
  if (
    !validVolumeRange(range) ||
    drafts.length !== range.end - range.start + 1 ||
    drafts.some(
      (draft) =>
        !draft.title.trim() || draft.summary.trim().length < range.length,
    )
  )
    throw Error("请检查起止卷号、生成卷数和每卷大纲字数。");
  const volumes = assignedVolumes(book);
  while (volumes.length < range.end) volumes.push(volume());
  book.volumes = [...volumes, ...book.volumes.filter((v) => v.unassigned)];
  drafts.forEach((draft, i) => {
    const target = volumes[range.start - 1 + i];
    target.title = draft.title.trim();
    target.summary = draft.summary.trim();
  });
}
