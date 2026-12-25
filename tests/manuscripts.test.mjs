import { test } from "node:test";
import assert from "node:assert/strict";
import { examples } from "../src/examples.ts";
import {
  chapters,
  manuscript,
  snapshot,
  words,
  workflow,
} from "../src/model.ts";
import {
  attachText,
  needsText,
  prepareSave,
  releaseText,
} from "../src/manuscripts.ts";

function setup() {
  const lib = examples();
  const book = lib.books[0];
  const rows = chapters(book);
  rows[0].versions = [{ date: 1, body: "历史稿" }];
  const save = () => prepareSave({ lib, revision: "rev" });
  const payload = rows.map((c) => [c.id, c.body, c.versions]);
  return { book, rows, save, payload };
}

test("书架释放正文和历史，保留进度和字数，打开后完整恢复", () => {
  const { book, rows, save, payload } = setup();
  const original = JSON.stringify(book);
  const count = words(book);
  const step = workflow(book);
  save().committed();
  releaseText(book);
  assert.ok(needsText(book));
  assert.equal(words(book), count);
  assert.deepEqual(workflow(book), step);
  assert.ok(rows.every((c) => !c.body && !c.versions.length));
  assert.ok(!save().data.includes("历史稿"));
  assert.throws(() => attachText(book, payload.slice(1)));
  assert.ok(rows.every((c) => !c.body));
  attachText(book, payload.reverse());
  assert.equal(JSON.stringify(book), original);
  assert.ok(manuscript(book).includes(rows[0].body));
  assert.ok(!needsText(book));
});

test("仅上传修改章节，保存版本和编辑过程中再次修改不会丢失", () => {
  const { book, rows, save } = setup();
  save().committed();
  const first = rows[0];
  snapshot(first);
  const patch = save();
  const sent = chapters(JSON.parse(patch.data).lib.books[0]);
  assert.equal(sent[0].versions.length, 2);
  assert.ok(
    sent.slice(1).every((c) => c.reuse && !("body" in c) && !("versions" in c)),
  );
  first.body = "保存期间继续写";
  patch.committed();
  releaseText(book);
  assert.equal(first.body, "保存期间继续写");
  assert.ok(save().data.includes("保存期间继续写"));
  save().committed();
  assert.ok(!save().data.includes("保存期间继续写"));
  first.body = "";
  assert.equal(chapters(JSON.parse(save().data).lib.books[0])[0].body, "");
});

test("保存失败后仍能导出当前稿件，下次保存重新发送", () => {
  const { book, rows, save } = setup();
  rows[0].body = "未落盘的新稿";
  const attempt = save();
  releaseText(book);
  assert.ok(!needsText(book));
  assert.ok(manuscript(book).includes("未落盘的新稿"));
  assert.equal(save().data, attempt.data);
});
