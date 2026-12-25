import { useState } from "react";
import { Check } from "lucide-react";
import { Dialog } from "./Dialog";
export { Dialog } from "./Dialog";
import { book, type Book } from "./model";
import { GenreField } from "./GenreField";
import { Assist } from "./Assistant";
export function Cover({ title, cover }: { title: string; cover: number }) {
  return (
    <div className={"cover c" + cover} aria-hidden>
      <b>{title.slice(0, 7)}</b>
    </div>
  );
}
export type Info = Pick<Book, "title" | "genre" | "tags" | "cover">;
export function BookInfo({
  initial,
  close,
  submit,
}: {
  initial?: Book;
  close: () => void;
  submit: (data: Info) => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? ""),
    [base] = useState(() => initial ?? book("", "", 3)),
    [tags, setTags] = useState(initial?.tags),
    [genre, setGenre] = useState(initial?.genre ?? ""),
    [cover, setCover] = useState(initial?.cover ?? 3);
  const draft = { ...base, title, genre, tags, cover };
  return (
    <Dialog title={initial ? "编辑书籍信息" : "新建书籍"} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim())
            submit({
              title: title.trim(),
              genre: genre.trim(),
              tags,
              cover,
            });
        }}
      >
        <label>
          <span className="row between">
            书名
            <Assist
              field="书名"
              task="name"
              short={50}
              value={title}
              book={draft}
              change={setTitle}
            />
          </span>
          <input
            aria-label="书名"
            autoFocus
            required
            maxLength={50}
            placeholder="给故事起个名字"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <GenreField
          label="作品类型"
          book={draft}
          change={(value) => {
            setGenre(value.genre);
            setTags(value.tags);
          }}
        />
        <label>书籍封面</label>
        <div className="covers">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <button
              key={i}
              type="button"
              aria-label={"封面 " + (i + 1)}
              className={cover === i ? "chosen" : ""}
              onClick={() => setCover(i)}
            >
              <Cover title={title || "书名"} cover={i} />
              {cover === i && <Check />}
            </button>
          ))}
        </div>
        <footer>
          <button type="button" onClick={close}>
            取消
          </button>
          <button className="primary" disabled={!title.trim()}>
            {initial ? "保存更改" : "创建并进入设定"}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
