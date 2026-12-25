export const groups = {
  genre: "主分类",
  themes: "主题",
  roles: "角色",
  plots: "情节",
};
export type Group = keyof typeof groups;
export const groupKeys = Object.keys(groups) as Group[];
export type Tags = Record<Exclude<Group, "genre">, string[]>;
export type Classification = { genre: string; tags?: Tags };
export const emptyTags = (): Tags => ({ themes: [], roles: [], plots: [] });

export const options: Record<Group, string[]> = {
  genre:
    "西方奇幻 东方仙侠 科幻末世 都市高武 悬疑灵异 悬疑脑洞 抗战谍战 历史古代 历史年代 历史脑洞 都市种田 都市脑洞 都市日常 玄幻脑洞 战神赘婿 游戏体育 传统玄幻 都市修真 东方玄幻 古典仙侠 武侠江湖 星际科幻 末世求生 悬疑推理 刑侦探案 惊悚恐怖 军事战争 现实题材 职场商战 校园青春 现代言情 古代言情 幻想言情 古风权谋 宫斗宅斗 年代生活 仙侠奇缘 游戏竞技 轻小说 动漫衍生 短篇故事 玄幻 仙侠 武侠 奇幻 悬疑 科幻 都市 言情 青春 历史 现实 其他".split(
      " ",
    ),
  themes:
    "古代权谋 衍生 仕途 综影视 天灾 第一人称 赛博朋克 第四天灾 规则怪谈 搞笑轻松 古代 悬疑 克苏鲁 都市异能 末日求生 灵气复苏 高武世界 异世大陆 东方玄幻 谍战 清朝 宋朝 断层 武将 国运 综漫 开局 架空 奇幻仙侠 都市 玄幻 历史 体育 武侠 群像 第三人称 多视角 日常 治愈 热血 成长 家国情怀 亲情 友情 爱情 复仇 人性救赎 权力博弈 古典神话 蒸汽朋克 太空歌剧 硬科幻 平行世界 时间循环 未来世界 传统文化 国风 民俗 都市传说 校园 年代 经商 医疗 美食经营".split(
      " ",
    ),
  roles:
    "多女主 赘婿 全能 大佬 大小姐 特工 游戏主播 神探 贵族 皇帝 单女主 校花 无女主 女帝 特种兵 反派 神医 奶爸 学霸 天才 腹黑 扮猪吃虎 大女主 双男主 双女主 无男主 无CP 普通人 小人物 成长型主角 逆袭者 军师 将军 公主 王爷 科学家 工程师 律师 法医 警察 记者 教师 商人 剑客 修士 妖族 神明 萌宝 欢喜冤家 宿敌 师徒 青梅竹马".split(
      " ",
    ),
  plots:
    "都市江湖 风水秘术 斩神衍生 十日衍生 西游衍生 公版衍生 红楼衍生 甄嬛衍生 如懿衍生 惊悚游戏 卡牌 山海经 捉鬼 剑修 废土 副本 黑科技 无脑爽 魂穿 高手下山 黑化 迪化 发家致富 无后宫 争霸 1v1 升级流 灵魂互换 科举 封神 四合院 电竞 双重生 乡村 同人 打脸 破案 囤物资 钓鱼 网游 奥特同人 求生 无敌 民国 九叔 穿书 聊天群 大秦 龙珠 漫威 神奇宝贝 海贼 火影 职场 明朝 家庭 三国 末世 直播 无限流 诸天万界 大唐 宠物 外卖 星际 美食 剑道 盗墓 灵异 鉴宝 系统 神豪 重生 穿越 二次元 海岛 娱乐圈 空间 推理 洪荒 种田 基建 经营 养成 签到 退婚 逆袭 护送 寻宝 秘境探险 宗门建设 逃荒 流放 卧底 密室 连环案 反转 破镜重圆 先婚后爱 久别重逢 甜宠 双向奔赴 暗恋 追妻 失忆 救赎 强强联手 友情冒险 公路旅行".split(
      " ",
    ),
};
export function readTags(raw: unknown): Tags {
  const result = emptyTags();
  if (raw === undefined) return result;
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw Error("标签格式错误");
  for (const key of Object.keys(result) as (keyof Tags)[]) {
    const list = (raw as Partial<Tags>)[key] ?? [];
    if (
      !Array.isArray(list) ||
      list.some((x) => typeof x !== "string" || x.length > 32)
    )
      throw Error("标签格式错误");
    result[key] = [...new Set(list.map((x) => x.trim()).filter(Boolean))];
  }
  return result;
}
export function tagList(b: Classification) {
  return b.tags ? [...b.tags.themes, ...b.tags.roles, ...b.tags.plots] : [];
}
export function genreGuide(b: Classification) {
  const main = b.genre.trim();
  const tips = [
    [
      /悬疑|刑侦|惊悚|推理/,
      "铺设可回溯的线索和误导，控制各角色掌握的信息与揭晓时机。",
    ],
    [/科幻|星际|末世/, "让事件遵守技术边界与资源限制，写清规则对人的影响。"],
    [
      /仙侠|玄幻|武侠|奇幻|高武|修真/,
      "保持力量体系、能力代价与势力关系自洽，用选择和付出推动成长。",
    ],
    [
      /历史|权谋|宫斗|古代|谍战|军事/,
      "依照时代与制度安排称谓、行动条件和利益博弈。",
    ],
    [/脑洞|轻小说/, "围绕核心创意建立明确限制，让意外转折符合既定规则。"],
    [/种田/, "用资源、生产周期和经营决策呈现循序渐进的变化。"],
    [/短篇/, "集中于一次关键选择，尽早进入冲突，让结尾回应开篇。"],
    [/言情|青春|奇缘/, "用对话与行动呈现情感变化，铺垫关系转折。"],
    [/游戏|体育|竞技/, "遵守比赛或玩法规则，展现策略、得失与团队配合。"],
    [
      /都市|现实|职场|年代/,
      "用具体生活细节、职业逻辑和真实的人际动机支撑冲突。",
    ],
  ] as const;
  return (
    tips
      .filter(([pattern]) => pattern.test(main))
      .map(([, tip]) => tip)
      .join("") || "按主分类把握叙事节奏和读者期待。"
  );
}
