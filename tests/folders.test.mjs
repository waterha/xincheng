import { test } from "node:test";
import assert from "node:assert/strict";
import { folderName, textBook, linkFor } from "../src/folderBook.ts";
import {
  book,
  current,
  chapters,
  words,
  resumeStep,
  workflow,
  restore,
} from "../src/model.ts";
import { prepareSave, releaseText } from "../src/manuscripts.ts";

test("普通书稿以子目录分卷，数字和中文编号自然排序，卷首保留", () => {
  const files = [
    ["第十卷", "重逢", "十"],
    ["第二卷", "第十章", "丙"],
    ["第二卷", "第二章", "乙"],
    ["第一卷", "10 天亮", "# 天亮\n\n"],
    ["第一卷", "2 归途", "原文"],
    ["", "序", "序言"],
  ].map(([volume, title, body]) => ({ volume, title, body }));
  const b = textBook("D:\\小说\\山海", files);
  assert.equal(b.title, "山海");
  assert.deepEqual(
    b.volumes.map((v) => v.title),
    ["卷首", "第一卷", "第二卷", "第十卷"],
  );
  assert.deepEqual(
    chapters(b).map((c) => c.body),
    ["序言", "原文", "# 天亮\n\n", "乙", "丙", "十"],
  );
  assert.equal(current(b).c.title, "序");
  assert.equal(resumeStep(b), 3);
  assert.equal(workflow(book("新作", "科幻", 3)).limit, 0);
  assert.equal(
    resumeStep(restore(JSON.stringify({ book: b, format: "xincheng-2" }))),
    3,
  );
  assert.throws(() => textBook("空目录", []));
});
test("平铺书稿只生成一卷，空章阻止完结，保存记录不携带正文", () => {
  const b = textBook("长夜", [
    { volume: "", title: "第二夜", body: "" },
    { volume: "", title: "第一夜", body: "夜深了。" },
  ]);
  assert.equal(b.volumes.length, 1);
  assert.equal(words(b), 4);
  assert.equal(workflow(b).limit, 3);
  assert.deepEqual(Object.keys(linkFor(b, "书稿")), [
    "id",
    "title",
    "path",
    "trash",
  ]);
});
test("保存已有作品到新文件夹必须传入完整章节与历史稿", () => {
  const b = textBook("长夜", [{ volume: "", title: "归来", body: "夜深了。" }]);
  const c = chapters(b)[0];
  c.versions.push({ date: 1, body: "旧稿" });
  const state = { lib: { books: [b] }, revision: "a" };
  prepareSave(state).committed();
  assert.ok(!prepareSave(state).data.includes("夜深了。"));
  assert.deepEqual(JSON.parse(prepareSave(state, true).data).lib.books[0], b);
  releaseText(b);
  assert.throws(() => prepareSave(state, true));
});
test("Windows 文件夹名称处理特殊字符和设备名", () => {
  assert.equal(folderName("　甲：乙? / 春夜.  "), "甲：乙_ _ 春夜");
  assert.equal(folderName(".."), "");
  assert.equal(folderName("NUL.txt"), "_NUL.txt");
});
