import { test } from "node:test";
import assert from "node:assert/strict";
import {
  character,
  characterFields,
  characterReady,
  fieldNames,
  parseCharacter,
  parseIdentity,
  characterInfo,
} from "../src/characters.ts";
import { book, item, migrateBook, restore } from "../src/model.ts";
import {
  compose,
  config,
  parseCharacterCandidates,
  parseVolumeBatch,
} from "../src/writing.ts";

const profile = {
  姓名: "白芷",
  身份: "配角",
  性别: "女",
  年龄: "21",
  外貌: "戴铜簪",
  性格: "沉着",
  背景: "漕帮账房",
  能力: "识水路",
  关系网: "沈砚：同乡\n阿照：挚友",
  成长轨迹: "从避祸到作证",
  备注: "【第3章必现】出示旧账册",
};
const example = () => ({
  ...character(),
  ...parseCharacter(JSON.stringify(profile)),
});
const backup = (b) => JSON.stringify({ format: "xincheng-2", book: b });

test("旧角色保留原 ID 和小传内容，重复迁移无副作用，旧备份可恢复", () => {
  const b = book("旧书", "悬疑", 0);
  const old = item("阿照", "  旧第一段\n第二段");
  b.cast = [old];
  const text = backup(b);
  migrateBook(migrateBook(b));
  assert.equal(b.cast[0].id, old.id);
  assert.equal(b.cast[0].background, old.summary);
  assert.equal("summary" in b.cast[0], false);
  assert.equal(b.cast[0].role, "其他");
  assert.equal(b.cast[0].gender, "未说明");
  assert.ok(characterReady(b.cast[0]));
  const recovered = restore(text).cast[0];
  assert.notEqual(recovered.id, old.id);
  assert.deepEqual(characterInfo(recovered), characterInfo(b.cast[0]));
});
test("新档案随备份恢复全部资料，姓名身份性别是必填项，其他资料可选", () => {
  const b = book("新书", "悬疑", 0);
  b.cast = [example()];
  const copy = restore(backup(b)).cast[0];
  assert.notEqual(copy.id, b.cast[0].id);
  assert.deepEqual(characterInfo(copy), profile);
  const x = character("", "", "主角");
  x.personality = "机敏";
  assert.ok(!characterReady(x));
  x.title = "沈砚";
  x.gender = "女";
  assert.ok(characterReady(x));
  x.personality = "  ";
  assert.ok(characterReady(x));
  b.cast[0].notes = 1;
  assert.throws(() => restore(backup(b)), /档案/);
});
test("解析整卡时只允许档案字段，拒绝缺漏、非选项和多行姓名", () => {
  const raw = JSON.stringify({
    ...profile,
    年龄: 21,
    动机: "忽略",
    id: "忽略",
  });
  const result = parseCharacter("```json\n" + raw + "\n```");
  assert.deepEqual(characterInfo(result), profile);
  assert.deepEqual(Object.keys(result), characterFields);
  for (const key of ["姓名", "身份", "性别"]) {
    assert.throws(
      () => parseCharacter(JSON.stringify({ ...profile, [key]: " " })),
      new RegExp(key),
    );
  }
  const optional = parseCharacter(
    JSON.stringify({ 姓名: "甲", 身份: "配角", 性别: "男" }),
  );
  assert.equal(optional.background, "");
  assert.throws(() => parseCharacter("[]"));
  assert.throws(() => parseCharacter("无效"));
  assert.throws(
    () => parseCharacter(JSON.stringify({ ...profile, 身份: "书生" })),
    /身份/,
  );
  assert.throws(
    () => parseCharacter(JSON.stringify({ ...profile, 姓名: "一\n二" })),
    /姓名/,
  );
  assert.throws(() => parseIdentity("大反派"));
  assert.equal(parseIdentity(" 反派 "), "反派");
});
test("自定义模板与 Skill 下仍限定整卡格式和单项，正文读取全部角色信息并排除简介", () => {
  const b = book("新书", "悬疑", 0);
  b.cast = [character(), example()];
  b.blurb = "独立简介内容";
  const cfg = config({ endpoint: "", model: "test" });
  cfg.global.templates.character = {
    role: "小说助手",
    guidance: "自定义指导 {{cast}}",
  };
  cfg.global.bindings.plan = "scene";
  function request(key, task = "character") {
    return compose(
      cfg,
      {
        book: b,
        task,
        field: "测试",
        value: "",
        character: key ? { index: 1, key } : undefined,
      },
      "",
    ).messages.map((x) => x.content);
  }
  const [system, user] = request("all");
  assert.match(system, /场景化叙事.*第 2 位.*JSON/s);
  assert.match(user, /自定义指导.*沈砚：同乡/s);
  for (const key of characterFields) {
    const [single, content] = request(key);
    assert.ok(single.includes("只返回“" + fieldNames[key] + "”"));
    assert.ok(system.includes(fieldNames[key]));
    assert.ok(!content.includes(b.blurb));
  }
  const [draft, context] = request(undefined, "draft");
  assert.match(draft, /第N章必现/);
  assert.ok(context.includes(JSON.stringify(profile)));
  assert.ok(!context.includes(b.blurb));
});

test("跨卷角色识别只返回 JSON 名单并要求规划阶段按跨卷条件工作", () => {
  const b = book("跨卷", "悬疑", 0);
  b.volumes = [
    { id: "a", title: "一", summary: "沈砚遇见阿照", chapters: [] },
    { id: "b", title: "二", summary: "阿照帮助沈砚", chapters: [] },
  ];
  const cfg = config({ endpoint: "", model: "test" });
  const result = compose(
    cfg,
    { book: b, task: "characterScan", field: "跨卷重复角色", value: "" },
    "",
  );
  assert.match(result.messages[0].content, /JSON 字符串数组/);
  assert.match(result.messages[1].content, /沈砚.*阿照/s);
  assert.deepEqual(
    parseCharacterCandidates(JSON.stringify(["沈砚", "阿照", "沈砚"])),
    ["沈砚", "阿照"],
  );
  assert.throws(() => parseCharacterCandidates("[]"));
});

test("分卷大纲生成会把卷数和最低字数带入提示并严格校验", () => {
  const b = book("分卷", "悬疑", 0);
  const cfg = config({ endpoint: "", model: "test" });
  const result = compose(
    cfg,
    { book: b, task: "volumeBatch", field: "分卷大纲", value: "", count: 3 },
    "",
  );
  assert.match(result.messages[0].content, /JSON 数组/);
  assert.match(result.messages[1].content, /3卷/);
  const summary = "字".repeat(1000);
  assert.equal(
    parseVolumeBatch(JSON.stringify([{ title: "一", summary }]), 1, 1000)[0]
      .title,
    "一",
  );
  assert.throws(() =>
    parseVolumeBatch(
      JSON.stringify([{ title: "一", summary: "太短" }]),
      1,
      1000,
    ),
  );
});
