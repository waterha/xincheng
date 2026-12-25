import { useState, useRef } from "react";
import { Check, ListFilter, Search, X, Plus } from "lucide-react";
import { Dialog } from "./Dialog";
import { Assist } from "./Assistant";
import { type Book } from "./model";
import {
  emptyTags,
  groups,
  groupKeys,
  options,
  type Group,
  type Classification,
} from "./genres";
import "./genres.css";

type Props = {
  book: Book;
  change: (value: Classification) => void;
  label: string;
};
export function GenreField({ book, change, label }: Props) {
  const [open, setOpen] = useState(false);
  const { genre, tags } = book;
  const setGenre = (genre: string) => change({ genre, tags });
  return (
    <div className="genreField">
      <div className="row between">
        <b>{label}</b>
        <Assist
          task="name"
          short={16}
          field={label}
          value={genre}
          book={book}
          extra="根据书名、已有标签和设定推荐一个最贴切的小说主分类，只写类型名。"
          change={setGenre}
        />
      </div>
      <div className="row">
        <input
          aria-label={label}
          className="grow"
          maxLength={16}
          value={genre}
          placeholder="主分类或自定义类型"
          onChange={(e) => setGenre(e.target.value)}
        />
        <button type="button" className="outline" onClick={() => setOpen(true)}>
          <ListFilter />
          选择分类与标签
        </button>
      </div>
      {tags &&
        groupKeys.map(
          (k) =>
            k !== "genre" &&
            tags[k].length > 0 && (
              <div key={k} className="genreLine">
                <small>{groups[k]}</small>
                {tags[k].map((t) => (
                  <button
                    type="button"
                    key={t}
                    aria-label={"移除" + groups[k] + "标签 " + t}
                    onClick={() =>
                      change({
                        genre,
                        tags: { ...tags, [k]: tags[k].filter((x) => x !== t) },
                      })
                    }
                  >
                    {t}
                    <X />
                  </button>
                ))}
              </div>
            ),
        )}
      {open && (
        <GenrePicker
          book={book}
          close={() => setOpen(false)}
          confirm={change}
        />
      )}
    </div>
  );
}

function GenrePicker({
  book,
  close,
  confirm,
}: {
  book: Book;
  close: () => void;
  confirm: Props["change"];
}) {
  const [genre, setGenre] = useState(book.genre.trim());
  const [tags, setTags] = useState(book.tags ?? emptyTags());
  const [filter, search] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const query = filter.trim();
  function selected(k: Group) {
    return k === "genre" ? (genre ? [genre] : []) : tags[k];
  }
  function toggle(k: Group, t: string) {
    if (k === "genre") setGenre(genre === t ? "" : t);
    else
      setTags({
        ...tags,
        [k]: tags[k].includes(t)
          ? tags[k].filter((x) => x !== t)
          : [...tags[k], t],
      });
  }
  function jump(k: Group) {
    search("");
    requestAnimationFrame(() =>
      list.current
        ?.querySelector('[data-group="' + k + '"]')
        ?.scrollIntoView({ block: "start" }),
    );
  }
  return (
    <Dialog title="选择作品类型" close={close}>
      <div className="genrePicker">
        <div className="genreSearch">
          <Search />
          <input
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
            type="search"
            aria-label="搜索分类与标签"
            maxLength={32}
            value={filter}
            placeholder="搜索分类与标签，也可输入自定义词"
            onChange={(e) => {
              search(e.target.value);
              if (list.current) list.current.scrollTop = 0;
            }}
          />
        </div>
        <div className="genreNav">
          {groupKeys.map((k) => (
            <button key={k} type="button" onClick={() => jump(k)}>
              {groups[k]}
              <span>{selected(k).length}</span>
            </button>
          ))}
        </div>
        <div ref={list} className="genreList">
          {groupKeys.map((k) => {
            const chosen = selected(k);
            const items = [...new Set([...options[k], ...chosen])].filter((t) =>
              t.toLowerCase().includes(query.toLowerCase()),
            );
            const add =
              query &&
              !items.includes(query) &&
              query.length <= (k === "genre" ? 16 : 32);
            if (!items.length && !add) return null;
            return (
              <div className="genreGroup" data-group={k} key={k}>
                <div className="row">
                  <b>{groups[k]}</b>
                  <small>
                    {k === "genre" ? "单选 · 进入大纲前必填" : "多选"}
                  </small>
                  {!!chosen.length && (
                    <button
                      type="button"
                      className="link"
                      onClick={() =>
                        k === "genre"
                          ? setGenre("")
                          : setTags({ ...tags, [k]: [] })
                      }
                    >
                      清空{groups[k]}
                    </button>
                  )}
                </div>
                <div className="genreChoices">
                  {items.map((t) => (
                    <button
                      type="button"
                      key={t}
                      aria-pressed={chosen.includes(t)}
                      onClick={() => toggle(k, t)}
                    >
                      {chosen.includes(t) && <Check />}
                      {t}
                    </button>
                  ))}
                  {add && (
                    <button
                      type="button"
                      className="customTag"
                      aria-label={"添加到" + groups[k] + " " + query}
                      onClick={() => {
                        toggle(k, query);
                        jump(k);
                      }}
                    >
                      <Plus />
                      {query}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <div className="genreSelection">
          {!genre && !Object.values(tags).flat().length && (
            <small>AI 创作会参考主分类、主题、角色和情节标签。</small>
          )}
          {groupKeys.map((k) =>
            selected(k).map((t) => (
              <button
                type="button"
                key={k + t}
                title={groups[k]}
                aria-label={"取消选择" + groups[k] + " " + t}
                onClick={() => toggle(k, t)}
              >
                {t}
                <X />
              </button>
            )),
          )}
        </div>
        <footer>
          <button type="button" onClick={close}>
            取消
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => {
              confirm({ genre, tags });
              close();
            }}
          >
            <Check />
            确认选择
          </button>
        </footer>
      </div>
    </Dialog>
  );
}
