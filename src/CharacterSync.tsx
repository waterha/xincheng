import { Sparkles } from "lucide-react";
import { Dialog } from "./Dialog";
import { character } from "./characters";
import {
  completion,
  compose,
  config,
  parseCharacterCandidates,
  sessionKeys,
} from "./writing";
import { useGenerationQueue } from "./GenerationQueue";
import type { Book, Library } from "./model";
import { assignedVolumes } from "./volumes";
function outlineText(volume: Book["volumes"][number]) {
  return [
    volume.title,
    volume.summary,
    ...volume.chapters.flatMap((chapter) => [chapter.title, chapter.summary]),
  ].join("\n");
}
export function CharacterSync({
  book,
  lib,
  settings,
  close,
  update,
}: {
  book: Book;
  lib: Library;
  settings: () => void;
  close: () => void;
  update: () => void;
}) {
  const queue = useGenerationQueue();
  const resolved = compose(
    config(lib),
    { book, task: "characterScan", field: "跨卷重复角色", value: "" },
    "",
  );
  function identify() {
    queue.add({
      title: book.title,
      field: "跨卷重复角色",
      bookId: book.id,
      available: () => assignedVolumes(book).length >= 2,
      run: async (signal, progress, commit) => {
        const request = compose(
          config(lib),
          { book, task: "characterScan", field: "跨卷重复角色", value: "" },
          "",
        );
        progress("正在识别跨卷重复角色");
        const raw = await completion(
          request.profile,
          sessionKeys.get(request.profile.id) ?? "",
          request.messages,
          AbortSignal.any([signal, AbortSignal.timeout(120000)]),
        );
        const names = parseCharacterCandidates(raw);
        commit(() => {
          const known = new Set(book.cast.map((person) => person.title.trim()));
          for (const name of names) {
            if (
              known.has(name) ||
              !assignedVolumes(book).every((volume) =>
                outlineText(volume).includes(name),
              )
            )
              continue;
            const person = character(name, "", "其他");
            person.gender = "未说明";
            book.cast.push(person);
            known.add(name);
          }
          update();
        });
      },
    });
    close();
  }
  return (
    <Dialog title="同步跨卷重复角色" close={close}>
      <div className="assistant characterSync">
        <p className="muted">
          只会自动加入在全部 {assignedVolumes(book).length}{" "}
          卷的卷走向或章节大纲中都出现的人物，已有角色会跳过。
        </p>
        <footer>
          {!resolved.profile.endpoint || !resolved.profile.model ? (
            <button onClick={settings}>配置模型</button>
          ) : (
            <button
              className="primary"
              disabled={assignedVolumes(book).length < 2}
              onClick={identify}
            >
              <Sparkles />
              开始生成
            </button>
          )}
        </footer>
      </div>
    </Dialog>
  );
}
