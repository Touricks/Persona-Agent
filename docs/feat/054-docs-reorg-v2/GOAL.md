---
type: feat
scope: docs
layers: [docs]
status: completed
date: 2026-07-09
commits: []
adr: []
---

# GOAL:docs 目录 v2 重构(conventional-commits 型分类)

## 目标

把 docs/ 重组为「core=系统现状真源、feat/fix/chore/test/eval=append-only 过程记录」两层结构:

1. `docs/core/` 只剩"系统现在是什么":product/、techstack/(上提)、architecture/(6 张 _v1 视图 + modules/<module>.md 每模块一页)、contracts/(+dto_index.md)、deploy/(新)、testing/(含合并后的 postman/)、decisions/。
2. `docs/logs/` 整目录消失,111 个文件(勘误:原 112,postman version 实为 23 非 24)按 `docs/feat/054-docs-reorg-v2/mapping.md` 逐行落位到类型目录,统一 `<NNN>-<scope>-<slug>` 命名 + frontmatter,各类型目录带 INDEX.md。
3. 消费方(CLAUDE.md、.claude/agents/、根 README、5 个模块 README、项目 memory)路径同步,`rg "docs/logs" --glob '!docs/**'` 代码与配置零命中(唯一豁免见 S6)。

## 运行上下文(执行前必读)

- 工作目录:`/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent`。
- **docs/ 已全量纳入 git**(2026-07-09 用户调整 .gitignore,作为本次重构安全网)。迁移动作开始前必须确认安全网提交存在且已推送 remote(S0);此后所有搬移一律用 `git mv`,可随时回滚。
- `docs_archived/` 目前不存在;快照刷新为**可选**步骤(git 安全网已足够),不要为它阻塞。
- `docs/archive/`、`docs/customers/`、`docs/reference/` 内容一律不动、不盘点(archive 仅在 S5 specs 迁入时新建子目录)。
- 不改任何 `apps/`、`packages/` 下的 `.ts/.tsx` 代码文件;模块 README.md 的文档路径指针更新属文档维护,允许(S6)。
- 分拣与命名不做现场判断:一切以同目录 `mapping.md` 为准;发现 mapping 与磁盘现状不符时停下回报,不自行改判。
- 每个切片完成后单独 `git commit`,message 按 `chore(docs): <切片摘要>` 书写;不写任何署名/生成器信息。

## 参考文档

- `docs/feat/054-docs-reorg-v2/PRD.md` — 目标结构、命名/frontmatter 约定、锁定决策(本 GOAL 上游真值)
- `docs/feat/054-docs-reorg-v2/mapping.md` — **全量分拣映射表(执行真值)**:§1 依赖扫描命中与处置、§2 模块真值/进展判定、§3 task_summary 56 篇逐篇映射、§4 issues/tasks/postman/core 内部落位、§5 新号 055–081 总表、§6 112 文件对账
- `docs/core/migration/docs_reorg_20260706.md` — 上一轮重整的原则记录(迁移后位于 `docs/chore/073-...`)

## 锁定决策(摘自 PRD,不得重开)

1. 类型目录拼写用 `chore`(与 commit type 一致);scope 用命名+frontmatter,不加子目录层级。
2. 文件名 `<NNN>-<scope>-<slug>.md`,编号全局递增;task_summary 保留原编号,2 篇日期命名文件补号 055/056,新迁模块进展文档取 057–080,本次映射记录 081。
3. frontmatter 必填 `type/scope/layers/status/date`,选填 `commits/adr`;**只对迁入类型目录的存量文档补写**,ADR 与 core 内文件不加。
4. postman 资产合并到 `docs/core/testing/postman/` 一处;`docs/test/` 与 `core/testing/` 并存(策略常改写 vs 过程 append-only)。
5. `dto_index.md` 只放指针(`packages/contracts/src/...` + 一句话语义),不复制类型定义。
6. `docs/logs/logs.md`(自由输入豁免记录)属现状真值,迁 `docs/core/testing/free-input-exceptions.md`。

## 按序切片

### S0 前置:安全网确认 + 依赖扫描复核(串行,最先)

1. `git log --oneline -5 -- docs/` 确认 docs/ 全量安全网提交存在;`git status --porcelain docs/` 若有未提交项,先提交(`chore(docs): safety-net snapshot before reorg v2`);确认已推送 remote(`git branch -r --contains <hash>` 或 push)。
2. 复跑 mapping.md §1 的 rg 扫描命令,命中集合应与 §1 表一致(允许本 GOAL/mapping 自身新增命中);不一致则停下回报。
3. (可选)如需额外保险,`rsync -a docs/ docs_archived/` 建快照。

**验收门**:安全网 commit hash 记入本切片 commit message;扫描 diff 为空或已回报裁决。

### S1 建骨架(可与 S2 并行,文件域不冲突)

1. 新建 `docs/fix/ docs/chore/ docs/test/ docs/eval/ docs/ci/ docs/build/`。
2. `feat/fix/chore/test/eval` 各建 `INDEX.md`,统一表头:`| 编号 | scope | layers | 标题 |`,并写一行说明"reporter 收尾时追加"。feat/INDEX.md 首行登记已存在的 `054 | docs | [docs] | docs 目录 v2 重构(本目录)`。
3. `ci/README.md`、`build/README.md` 占位:一句话说明预留用途,不产内容。

**验收门**:`ls docs/{fix,chore,test,eval,ci,build}` 全部存在;5 个 INDEX.md 表头逐字一致。

### S2 core 内部重整(可与 S1 并行)

按 mapping.md §4「postman 合并」「logs.md」「core 内部重整」三张表逐行 `git mv`/新建:

1. `git mv docs/core/architecture/techstack docs/core/techstack`(14 文件整目录)。
2. 新建 `docs/core/deploy/`,迁入 runbook;`implementation/`、`migration/` 按表清空后删除(其中 2+1 个文件分别迁 chore/059、073 与 feat/060——这三个文件的 frontmatter 在本片一并补写,INDEX 行留待 S3 后统一核对)。
3. postman 五处来源合并到 `docs/core/testing/postman/`;`docs/logs/logs.md` → `docs/core/testing/free-input-exceptions.md`。
4. 新建 `docs/core/contracts/dto_index.md`:按 §4 清单列 `packages/contracts/src/` 14 个模块文件,每行"路径 + 一句话语义",写前用 `ls packages/contracts/src/` 核对现状。
5. 同步 `docs/core/README.md` 与 `docs/README.md` 的目录导航与内部链接(architecture/techstack → techstack 等)。

**验收门**:`ls docs/core` 恰为 `README.md product techstack architecture contracts deploy testing decisions`;`rg -l "architecture/techstack" docs/core docs/README.md` 零命中;`ls docs/core/testing/postman/version | wc -l` = 23(勘误:原写 24 系 mapping 重复计数,已按安全网提交 c53c7c3 核实为 23);`docs/core/contracts/postman`、`docs/core/implementation`、`docs/core/migration` 不存在。

### S3 task_summary 56 篇搬移(依赖 S1;域内独立,可整片派单)

按 mapping.md §3 表逐行执行,每篇三步:`git mv 原路径 新路径` → 文件头插入 frontmatter(type=目标目录、scope/layers/date 照表、status: completed)→ 对应 INDEX.md 追加一行。不改正文任何内容。

**验收门**:`ls docs/logs/task_summary` 目录不存在;`ls docs/feat/*.md | wc -l` = 46 + `ls docs/fix/*.md`(文件,不含目录)= 4 + chore = 5(此时另有 S2 迁入的 059/073 → 7)+ test = 1;抽查任意 5 篇 `head -8` 均为合法 frontmatter;各 INDEX 行数与该目录条目数一致。

### S4 modules 拆分(依赖 S1;与 S3、S5 文件域不冲突,可并行)

按 mapping.md §2 五张模块表执行:

1. 外迁:chat 4 篇(057/069/070 → feat、058 → eval)、chat PRD → `docs/core/product/chat_prd_v1.md`(core 内,不加 frontmatter)、evaluation 2 篇 → eval、i18n 2 项(074 → feat、eval/ 整目录 → `docs/test/075-i18n-acceptance-gates/`)、personaBuild 1 篇 → feat/071、transfer 3 篇 → feat/076–078。外迁文档补 frontmatter(值见 §2/§5),INDEX 追加。
2. 一页真值:`modules/chat.md`(= 原 README 骨架 + CLAUDE.md 成本约束节 + 文件表行改指新路径)、`modules/transfer.md`(同法)、`modules/i18n.md`(= 原 prd.md 移动改名,顶部 Status 行注明"即模块真值")、`modules/evaluation.md`、`modules/personaBuild.md`(新写,各 ≤1 页:现状 Status + 指向 techstack/ADR/外迁文档/代码 README 的链接列表)。
3. 删除 5 个模块子目录(含 chat/transfer 的 CLAUDE.md、README.md 原件)。

**验收门**:`find docs/core/architecture/modules -mindepth 1 -maxdepth 1` 恰为 5 个 `.md` 文件、0 个目录;5 个一页真值内所有 `docs/` 相对链接指向存在的文件(逐链接 `test -e` 抽查);chat.md 与 transfer.md 含「验收成本约束」节。

### S5 杂项归位(依赖 S1;可与 S3/S4 并行)

1. 按 mapping.md §4 issues 表(7 行:063–068、072)与 tasks 表(079、080)执行;拍平条目丢弃空壳目录;目录型条目整目录 `git mv` 后在主文档补 frontmatter;INDEX 追加。
2. 确认 `docs/logs/` 只剩空壳后删除整个 `docs/logs/`。
3. **以下两项待用户确认后执行,未确认则跳过并在返回中注明**:
   a. `git mv specs docs/archive/speckit-specs`(120 文件,全部对应已交付任务);
   b. 删除 `.specify/` 整目录(constitution.md 已核实为未填写模板);
   c. 随后移除 `.gitignore` 中 `specs/`、`.specify/` 两行死条目。

**验收门**:`test ! -e docs/logs`;fix/ 目录条目数 = 12(4 文件 + 6 拍平文件 + 2 目录);079/080 就位;3a–3c 要么全部完成、要么明确记录"未获确认,跳过"。

### S6 消费方同步(依赖 S2–S5 全部完成)

按 mapping.md §1 处置列逐行执行:

1. CLAUDE.md:重写「重要参考文件保存位置」节(新增类型目录条目、docs 进 git 现状、techstack 新路径);L49 Testing policy 路径;L53 i18n 承载文档路径;L77/79 Postman policy 路径(root.json 模板与 version/ 惯例保留,仅换目录)。
2. `.claude/agents/` 三个 agent 的 docs 路径指针:reporter(task_summary → 类型目录 + INDEX 追加职责;任务目录 → `docs/<type>/<NNN>-<scope>-<slug>/`)、tech-designer(GOAL 落位新惯例、techstack 路径)、product-designer(任务级 PRD 落位新惯例)。
3. 根 README.md L11/L14;apps/web、apps/worker、packages/db、packages/ai、packages/eval-harness 五个 README 的指针行(仅改路径字符串,不动其余内容)。
4. 项目 memory:更新 `/Users/carrick/.claude/projects/-Users-carrick-ResearchWorkspace-Project-PersonaAgent-person-agent/memory/docs-git-policy.md`(docs 已全量进 git、新目录结构、真值仍 = docs/core)及 MEMORY.md 对应行。
5. 新建 `docs/chore/081-docs-reorg-v2-mapping.md`(指向 `docs/feat/054-docs-reorg-v2/mapping.md` + 一段迁移摘要)并登记 INDEX。
6. **豁免记录**:`apps/web/scripts/reflow-acceptance.ts:10` 为代码注释引用旧路径,按 PRD 不改代码,列入「后续项」。

**验收门**:`rg -n --hidden --no-ignore -g '!node_modules' -g '!docs/**' -g '!.git/**' "docs/logs" .` 唯一命中为 reflow-acceptance.ts:10;`rg -n "docs/core/architecture/techstack|docs/core/implementation|docs/core/migration|docs/core/contracts/postman" . -g '!docs/archive/**' -g '!node_modules/**' -g '!.git/**' --hidden --no-ignore` 在 docs/chore、docs/feat 历史记录之外零命中(历史文档正文里的旧路径不改,属历史事实)。

### S7 端到端验收(最后,串行)

成功标准逐条核查并把命令输出摘要写入本切片 commit message 或验收备注:

1. `test ! -e docs/logs && echo PASS`
2. 类型目录计数对账(见下方 verification 脚本)总数 = 112 迁移文件全落位。
3. `ls docs/core` 八项;Plan agent 视角抽查:core 内 `rg -l "execution|master-prompt|roadmap|review" docs/core --glob '!decisions/**'` 无过程性文档残留(chat_prd_v1、runbook 等真值除外,逐命中人工判读)。
4. 五个 INDEX.md 行数 = 对应目录条目数(md 文件 + 编号目录)。
5. CLAUDE.md 中出现的每个 `docs/...` 路径 `test -e` 全部存在。
6. `git diff --check` 干净;最终 `git push`。

## 端到端 verification(S7 用对账脚本)

```bash
cd /Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent
echo "feat md:";  ls docs/feat/*.md | wc -l          # 期望 46(task_summary)+9(057,060,069,070,071,074,076,077,078)+1(079)=56;另有 054 目录、INDEX.md 除外
echo "fix:";      find docs/fix -maxdepth 1 -mindepth 1 ! -name INDEX.md | wc -l   # 期望 12
echo "chore:";    ls docs/chore/*.md | grep -v INDEX | wc -l                        # 期望 8(5+059+073+081)
echo "test:";     find docs/test -maxdepth 1 -mindepth 1 ! -name INDEX.md | wc -l  # 期望 2(051 文件 + 075 目录)
echo "eval:";     ls docs/eval/*.md | grep -v INDEX | wc -l                         # 期望 3
echo "postman:";  ls docs/core/testing/postman/version/*.json | wc -l               # 期望 23(勘误,原 24)
echo "modules:";  find docs/core/architecture/modules -mindepth 1 | wc -l           # 期望 5
rg -n --hidden --no-ignore -g '!node_modules' -g '!docs/**' -g '!.git/**' "docs/logs" . || echo "docs/logs refs clean"
```

(feat 名义总数核对:INDEX 应有 57 行 = 054 目录 + 56 个 md。)

> 收尾记录(2026-07-09):S0–S6 全部执行完毕;S7 端到端验收经用户裁定**免做**(主会话已对各切片验收门逐一复核)。postman/总数勘误(23/111)见文内注记。

## 后续项(本次不做,返回时列给用户)

1. `apps/web/scripts/reflow-acceptance.ts:10` 注释路径更新 → 单独 fix 任务(顺带跑一次 `pnpm typecheck` 即可验收)。
2. S5-3 specs/ 与 .specify/ 处置若未获确认,原样保留,后续单独裁决。
3. `docs/practice.ts` 游离文件(docs 根,非文档)——本次不动,建议后续删除或归位。
4. commit message 纪律(`type(scope):` 与 docs 坐标系对齐)写入 CLAUDE.md 的建议:本次只改路径相关节,纪律条目由用户另行裁决。

## 风险

1. **INDEX.md 并发追加冲突**:S3/S4/S5 若并行派单,同一 INDEX.md 的 append 会互踩。缓解:并行时各片只 `git mv`+frontmatter,INDEX 行由 S6 前的一次统一补登;或按 S3 → (S4 ∥ S5) 串并混合。
2. **历史文档正文中的旧路径**:56+ 篇正文里大量 `docs/logs/...`、`docs/persona_memory_v10/...` 旧引用,属历史事实,一律不改;S6 验收命令已把 docs/ 内部排除。阅读者靠 chore/081 映射记录换算。
3. **一页真值压缩尺度**(PRD 未决问题):chat/transfer 的 CLAUDE.md 并入一页后失去"目录级 CLAUDE.md 自动加载"效果;若用户希望保留自动加载,可改为在新 modules/ 平级放 CLAUDE.md——执行中有争议回报主会话,默认按本 GOAL 并入。
4. **mapping 与磁盘漂移**:mapping.md 基于 2026-07-09 盘点;若执行时 docs/ 又有新增文件(如新 task_summary),先给新文件按同规则补行再动手,并在返回中注明。
5. **git mv 与未提交工作区**:当前分支有大量未提交代码改动(i18n 实现);S0 安全网提交只覆盖 docs/,执行期间不要触碰 apps/packages 未提交文件。
