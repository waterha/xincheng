import { useState } from "react";
import { Dialog } from "./Dialog";
export { Dialog } from "./Dialog";
import { book, type Book } from "./model";
import { GenreField } from "./GenreField";
import { Assist } from "./Assistant";
export type Info = Pick<Book, "title" | "genre" | "tags">;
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
    [genre, setGenre] = useState(initial?.genre ?? "");
  const draft = { ...base, title, genre, tags };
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
