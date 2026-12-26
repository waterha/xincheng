import test from "node:test";
import assert from "node:assert/strict";
import { formatWritingText, layoutGuidance } from "../src/writingLayout.ts";
import {
  compose,
  config,
  parseVolumeBatch,
  parseBatch,
} from "../src/writing.ts";
import { parseCharacter } from "../src/characters.ts";

test("长段落按句界分段，文字与标点完整保留，不拆开成对引号", () => {
  const dialogue = "“" + "他指向远方。".repeat(40) + "还没有结束。”";
  const raw =
    "脚步声从走廊传来。".repeat(28) + dialogue + "门外安静下来。".repeat(35);
  const result = formatWritingText(raw);
  assert.ok(result.includes("\n\n"));
  assert.equal(result.replace(/\s/g, ""), raw.replace(/\s/g, ""));
  assert.ok(result.includes(dialogue));
  assert.equal(formatWritingText(result), result);
});

test("短段落、已有标题列表、对话换行与代码块保持原有结构", () => {
  for (const text of [
    "## 世界规则\n\n规则说明。\n\n- 第一条\n- 第二条",
    "“你好。”\n\n“请进。”",
    "```text\n" + "脚步声。".repeat(100) + "\n```",
    "Alice 走进房间。",
  ])
    assert.equal(formatWritingText(text), text);
});

test("分卷、章节与角色 JSON 仅整理长字段，不破坏字段名和单行项", () => {
  const summary = "他走进大厅，发现了新的线索。".repeat(100);
  const volume = parseVolumeBatch(
    JSON.stringify([{ title: "初见", summary }]),
    1,
    1000,
  )[0];
  assert.equal(volume.title, "初见");
  assert.match(volume.summary, /\n\n/);
  const chapter = parseBatch(JSON.stringify([{ title: "门后", summary }]))[0];
  assert.match(chapter.summary, /\n\n/);
  const person = parseCharacter(
    JSON.stringify({
      title: "安泽",
      role: "主角",
      gender: "男",
      background: summary,
    }),
  );
  assert.equal(person.title, "安泽");
  assert.match(person.background, /\n\n/);
});

test("不同任务使用对应排版，自定义模板下仍有结构要求，单行任务不被改成多行", () => {
  const cfg = config({ endpoint: "", model: "writer" });
  cfg.global.templates.volume = { role: "写作助手", guidance: "扩写故事" };
  const volume = compose(
    cfg,
    { task: "volume", field: "本卷走向", value: "" },
    "",
  );
  assert.match(volume.messages[0].content, /小标题/);
  assert.match(volume.messages[0].content, /## 标题/);
  const body = layoutGuidance("draft");
  assert.match(body, /对话换人另起一段/);
  assert.match(body, /不要添加大纲式小标题/);
  assert.match(layoutGuidance("volumeBatch"), /JSON 转义/);
  assert.equal(layoutGuidance("name", 80), "");
  assert.equal(layoutGuidance("character", undefined, "title"), "");
});
