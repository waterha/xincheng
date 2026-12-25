import { volume, type Book } from "./model.ts";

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
  while (book.volumes.length < range.end) book.volumes.push(volume());
  drafts.forEach((draft, i) => {
    const target = book.volumes[range.start - 1 + i];
    target.title = draft.title.trim();
    target.summary = draft.summary.trim();
  });
}
