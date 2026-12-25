import {
  chapters,
  chars,
  type Library,
  type Book,
  type Chapter,
} from "./model.ts";

type Text = Pick<Chapter, "body" | "versions">;
type Payload = [string, string, Chapter["versions"] | null][];
const saved = new WeakMap<Chapter, Text>();

function unchanged(c: Chapter) {
  const last = saved.get(c);
  return (
    last &&
    c.body === last.body &&
    c.versions.length === last.versions.length &&
    last.versions.every(
      (v, i) => v.body === c.versions[i].body && v.date === c.versions[i].date,
    )
  );
}

export function needsText(b: Book) {
  return b.volumes.some((v) =>
    v.chapters.some((c) => c.savedChars !== undefined),
  );
}

export function attachText(b: Book, payload: Payload) {
  const rows = new Map(
    payload.map(([id, body, versions]) => [
      id,
      { body, versions: versions ?? [] },
    ]),
  );
  const pending = chapters(b).filter((c) => c.savedChars !== undefined);
  // Validate the entire response before exposing any chapter to the editor.
  for (const c of pending) {
    const row = rows.get(c.id);
    if (!row || typeof row.body !== "string" || !Array.isArray(row.versions))
      throw Error("缺少章节内容");
  }
  for (const c of pending) {
    const row = rows.get(c.id)!;
    c.body = row.body;
    c.versions = row.versions;
    delete c.savedChars;
    saved.set(c, { body: c.body, versions: c.versions.slice() });
  }
}

// A failed save or edits made while a save was in flight must remain resident.
export function releaseText(b: Book) {
  for (const c of chapters(b)) {
    if (!unchanged(c)) continue;
    c.savedChars = chars(c.body);
    c.body = "";
    c.versions = [];
    saved.delete(c);
  }
}

export function prepareSave<T extends Pick<Library, "books">>(
  next: {
    lib: T;
    revision: string;
  },
  full = false,
) {
  const changed = new Map<Chapter, Text>();
  function pack(c: Chapter) {
    const { body, versions, savedChars, ...fields } = c;
    if (full && savedChars !== undefined) throw Error("请先完整读取书稿");
    if (!full && (savedChars !== undefined || unchanged(c)))
      return { ...fields, reuse: true };
    // Capture the submitted version list before awaiting the disk write.
    changed.set(c, { body, versions: versions.slice() });
    return c;
  }
  const books = next.lib.books.map((b) => ({
    ...b,
    volumes: b.volumes.map((v) => ({ ...v, chapters: v.chapters.map(pack) })),
  }));
  return {
    data: JSON.stringify({
      revision: next.revision,
      lib: { ...next.lib, books },
    }),
    committed() {
      for (const [chapter, text] of changed) saved.set(chapter, text);
    },
  };
}
