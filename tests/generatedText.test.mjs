import test from "node:test";
import assert from "node:assert/strict";
import { cleanGeneratedText } from "../src/generatedText.ts";

test("移除英文过程标题及其说明，保留紧接其后的中文剧情", () => {
  const metadata =
    "**Fleshed out volume plot**\n\nExample metadata.\n**Planned first volume outline**\n\nExample metadata.\n**Designed cathedral dungeon scenario**\n\nExample metadata.";
  assert.equal(
    cleanGeneratedText(metadata + "现实世界的时间突然静止。"),
    "现实世界的时间突然静止。",
  );
  assert.equal(
    cleanGeneratedText(metadata.replaceAll("*", "\\*") + "中文正文"),
    "中文正文",
  );
});

test("英文过程说明后的 JSON 仍保留完整括号、字段名与代码围栏", () => {
  for (const result of [
    '[{"title":"天使","summary":"剧情"}]',
    '```json\n[{"title":"天使","summary":"剧情"}]\n```',
  ])
    assert.equal(
      cleanGeneratedText(
        "**Planned first volume outline**\nExample metadata.\n" + result,
      ),
      result,
    );
});

test("过滤显式过程标签，不把缺失的最终内容写入书稿", () => {
  assert.equal(
    cleanGeneratedText("<think>metadata</think>\n中文正文"),
    "中文正文",
  );
  assert.equal(
    cleanGeneratedText(
      "<analysis>metadata</analysis>\n<reasoning>metadata</reasoning>中文大纲",
    ),
    "中文大纲",
  );
  assert.throws(() => cleanGeneratedText("<think>metadata"));
  assert.throws(() => cleanGeneratedText("<thinking>metadata</thinking>"));
  assert.throws(() =>
    cleanGeneratedText("**Planned first volume outline**\nExample metadata."),
  );
});

test("保留外文专名、对话、JSON 格式和普通小说标题", () => {
  for (const text of [
    "安泽看见 NPC Alice，屏幕显示 ERROR 404。",
    "**第一卷：天使与恶魔**\n现实世界的时间突然静止。",
    "“Welcome, Alice.”他推开了门。",
    '[{"number":2,"title":"天使","summary":"安泽遇到 NPC Alice。"}]',
    '```json\n[{"title":"天使","summary":"剧情"}]\n```',
    "OK",
  ])
    assert.equal(cleanGeneratedText(text), text);
});
