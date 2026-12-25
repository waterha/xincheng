# Pagekin 1.5.6 · 写作规则与开发验证资料

上游项目为 [Pagekin](https://github.com/EthanYoQ/Pagekin/tree/ee3f08a914159e8860eaa5bc859bdb89f96e78b9)，作者信息为 AI Novel Writer Maintainers 和项目贡献者。以下材料保留 [GNU GPL v3](LICENSE.txt) 许可。上游提交为 ee3f08a914159e8860eaa5bc859bdb89f96e78b9。

- 2026-12-25，星程从上游 [builtin-writing-skills.ts](https://github.com/EthanYoQ/Pagekin/blob/ee3f08a914159e8860eaa5bc859bdb89f96e78b9/src/shared/builtin-writing-skills.ts) 提取全部八个内置写作 Skill，将数据定义转换为可直接编辑的 [skills.json](skills.json)。保留原始说明、阶段、版本、中文与英文正文，以及上游提供的日文显示名称和描述。规则文本未经改写。
- 星程源码仓库的 docs/pagekin/verify.zip 是上游 [.claude/skills/verify](https://github.com/EthanYoQ/Pagekin/tree/ee3f08a914159e8860eaa5bc859bdb89f96e78b9/.claude/skills/verify) 的 Git 归档，内含原始 SKILL.md 和所有引用文档。此开发工具依赖上游 Pagekin 测试环境，未启用，也不随站点构建发布。
