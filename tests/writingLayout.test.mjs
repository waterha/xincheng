import test from "node:test";
import assert from "node:assert/strict";
import {
  formatWritingText,
  layoutGuidance,
  outlineScope,
} from "../src/writingLayout.ts";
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

test("单卷与批量分卷都限定为卷级方向，自定义模板也不能把任务变成逐章细纲", () => {
  const cfg = config({ endpoint: "", model: "writer" });
  for (const task of ["volume", "volumeBatch"]) {
    cfg.global.templates[task] = {
      role: "小说助手",
      guidance: "按自定义格式创作",
    };
    const request = compose(
      cfg,
      {
        task,
        field: "本卷走向",
        value: "主角进入副本",
        count: 1,
        volumeLength: 1500,
        volumeRange:
          task === "volumeBatch"
            ? { start: 2, end: 2, length: 1000 }
            : undefined,
      },
      "",
    );
    const system = request.messages[0].content;
    assert.match(system, /只写卷级剧情走向/);
    assert.match(system, /细节留给第三步章节规划/);
    assert.match(system, /避免空泛的主题口号/);
    assert.match(system, /Skill 和模板须服从此任务范围/);
    assert.match(
      layoutGuidance(task),
      /本卷定位、主线走向、关键转折、卷末状态与承接/,
    );
    if (task === "volumeBatch") {
      assert.match(system, /JSON 数组/);
      assert.match(system, /第 2 卷至第 2 卷/);
    }
  }
});

test("第三步负责细化卷级方向，章内场景与行动仍保留明确生成要求", () => {
  for (const task of ["blueprint", "batch"]) {
    const request = compose(
      config({ endpoint: "", model: "writer" }),
      { task, field: "章节大纲", value: "" },
      "",
    );
    assert.match(
      request.messages[0].content,
      /章内事件、场景、人物行动和悬念在本阶段设计/,
    );
    assert.doesNotMatch(outlineScope(task), /本任务只写卷级剧情走向/);
  }
  assert.equal(outlineScope("draft"), "");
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
