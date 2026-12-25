import { useEffect, useMemo, useRef, useState } from "react";
import { Check, RefreshCw, Sparkles } from "lucide-react";
import { Dialog } from "./Dialog";
import { character } from "./characters";
import {
  completion,
  compose,
  config,
  parseCharacterCandidates,
  sessionKeys,
} from "./writing";
import type { Book, Library } from "./model";

function outlineText(book: Book, volume: Book["volumes"][number]) {
  return [volume.title, volume.summary]
    .concat(
      volume.chapters.flatMap((chapter) => [chapter.title, chapter.summary]),
    )
    .filter(Boolean)
    .join("\n");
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
  const [names, setNames] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const known = useMemo(
    () => new Set(book.cast.map((x) => x.title.trim())),
    [book.cast],
  );
  const volumes = book.volumes;
  useEffect(() => () => controller.current?.abort(), []);

  async function identify() {
    setBusy(true);
    setError("");
    setNames([]);
    setSelected(new Set());
    const resolved = compose(
      config(lib),
      { book, task: "characterScan", field: "跨卷重复角色", value: "" },
      "",
    );
    if (!resolved.profile.endpoint || !resolved.profile.model) {
      setBusy(false);
      setError("请先在 API 设置中配置规划阶段使用的模型。");
      return;
    }
    const ctrl = (controller.current = new AbortController());
    try {
      const raw = await completion(
        resolved.profile,
        sessionKeys.get(resolved.profile.id) ?? "",
        resolved.messages,
        ctrl.signal,
      );
      const all = new Set<string>();
      for (const name of parseCharacterCandidates(raw)) {
        if (
          !known.has(name) &&
          volumes.every((volume) => outlineText(book, volume).includes(name))
        )
          all.add(name);
      }
      const result = [...all];
      if (!result.length)
        throw Error("没有找到在所有分卷大纲中都出现的重复角色。");
      setNames(result);
      setSelected(new Set(result));
    } catch (e) {
      if (!ctrl.signal.aborted) setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function add() {
    for (const name of selected) {
      if (known.has(name)) continue;
      const person = character(name, "", "其他");
      person.gender = "未说明";
      book.cast.push(person);
    }
    update();
    close();
  }

  return (
    <Dialog title="同步跨卷重复角色" close={close}>
      <div className="assistant characterSync">
        <p className="muted">
          只会保留在全部 {volumes.length}{" "}
          卷的卷走向或章节大纲中都出现的姓名。地点、组织和只出现一次的人物不会加入。
        </p>
        {error && (
          <p className="danger" role="alert">
            {error}
          </p>
        )}
        {names.length > 0 && (
          <div className="syncList">
            {names.map((name) => (
              <label key={name}>
                <input
                  type="checkbox"
                  checked={selected.has(name)}
                  onChange={(event) => {
                    const next = new Set(selected);
                    event.target.checked ? next.add(name) : next.delete(name);
                    setSelected(next);
                  }}
                />
                <span>{name}</span>
                <Check />
              </label>
            ))}
          </div>
        )}
        <footer>
          <button
            className="outline"
            disabled={busy || volumes.length < 2}
            onClick={identify}
          >
            {busy ? <RefreshCw className="spin" /> : <Sparkles />}
            {busy ? "识别中" : "识别重复角色"}
          </button>
          {!lib.ai && !lib.endpoint && !lib.model && (
            <button onClick={settings}>配置 API</button>
          )}
          {names.length > 0 && (
            <button className="primary" disabled={!selected.size} onClick={add}>
              添加已选角色
            </button>
          )}
        </footer>
      </div>
    </Dialog>
  );
}
