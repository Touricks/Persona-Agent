---
type: test
scope: i18n
layers: [testing]
status: completed
date: 2026-07-07
---

# i18n 验收 harness（六道门）

Status: 可执行（2026-07-07）。本目录是 i18n 模块「完全分离」验收的可复用测试组件，与 `../prd.md` §7 六道门一一对应。

> **会话分工**：实现由 `/goal`（`../i18n-execution-master-prompt.md`）轮完成并自跑五道自动门；**本 harness 供验收会话独立复跑、签署最终验收**。实现轮的自证不替代此处的独立复跑。

## 组件清单

| 文件 | 作用 | 门 |
|---|---|---|
| `acceptance-manifest.json` | 声明式绑定：9 namespace→组件路径、CJK 基线、棘轮目标、六道门命令与判据。验收对着它跑，是单一真值 | 全部 |
| `run-acceptance.sh` | 编排器：按序跑全部门，写证据到 `evidence/<ts>/`，末尾出总判决 | 全部 |
| `gates/gate-cjk-scan.sh` | 中文侧门：CJK 扫描（排除 `locales/`），支持进度/范围/终局三模式 | ② |
| `gates/gate-hydration-matrix.sh` | SSR 承重门：`{workbench,landing}×{en,zh}` 四组合 + `zh` 断 `<html lang>` | ⑤ |
| `gates/gate-ratchet.sh` | 英文侧门：跑棘轮 lint + 报告 glob 覆盖进度（是否已达全量=验收信号） | ③ |
| 静态/parity/行为门 | 直接调既有命令（见下），无需专用脚本 | ①④⑥ |

## 六道门与判据

| # | 门 | 命令 | 通过判据 |
|---|---|---|---|
| ① | 静态门 | `pnpm typecheck` · `pnpm test` · `pnpm lint` · `git diff --check` | 全绿；实现文件 `rg 'TODO\|FIXME\|stub\|placeholder\|mock\|fake\|dummy'` 无未解释命中 |
| ② | CJK 扫描（中文侧） | `gates/gate-cjk-scan.sh --acceptance` | 全应用 tsx/ts（排除 `locales/`）零 CJK 命中 |
| ③ | 棘轮 `jsx-no-literals`（英文侧） | `gates/gate-ratchet.sh` | lint 0 error 且 glob 覆盖 `apps/web/**/*.tsx` 全量 |
| ④ | key parity（完整性） | `pnpm test`（含 `src/i18n/__tests__/parity.test.ts`） | 每 namespace `en`/`zh` 扁平 key 集合对称差为空 |
| ⑤ | hydration 矩阵（SSR 承重项） | `gates/gate-hydration-matrix.sh` | 四组合 `pageErrors=0`/`hydrationMessages=0`/`bodyEmotionStyleCount=0`；`zh` 组合 `htmlLang==="zh"` |
| ⑥ | 行为 | `pnpm test`（组件断默认英文 + `language-switch.test.tsx` 翻 zh） | 全绿 |

## 跑法

```bash
# 全量验收（需先起 dev server 供门⑤）
pnpm --filter @persona-memory/web dev           # 另开终端，起在 127.0.0.1:3000
docs/core/architecture/modules/i18n/eval/run-acceptance.sh

# 单门
docs/core/architecture/modules/i18n/eval/gates/gate-cjk-scan.sh --progress      # 迁移进度视图
docs/core/architecture/modules/i18n/eval/gates/gate-cjk-scan.sh --acceptance     # 终局判据
PERSONA_WEB_BASE_URL=http://127.0.0.1:3000 \
  docs/core/architecture/modules/i18n/eval/gates/gate-hydration-matrix.sh
docs/core/architecture/modules/i18n/eval/gates/gate-ratchet.sh
```

编排器对无法自动化的前置（门⑤需运行中的 server）做**探活**：server 不可达时门⑤记 `BLOCKED` 而非 `FAIL`，并在总结中要求验收人先起 server 重跑该门——绝不静默跳过（对齐根 `CLAUDE.md` no-mock/证据纪律）。

## 增量 vs 终局

- **增量**（某 slice/模块迁完）：门② `--strict <模块路径>` 只验该模块归零；门③④⑥ 全跑；门⑤ 仅当改动触及 workbench/landing 表面时复跑。
- **终局验收**（T3 后）：门② `--acceptance` 全应用零 CJK；门③ glob 已达全量；六道门全绿即签署。

## 证据布局

`run-acceptance.sh` 写 `evidence/<YYYYmmdd-HHMM>/`：每门一个 `gate-N.log` + 顶层 `summary.json`（各门 PASS/FAIL/BLOCKED + 关键计数 + hydration 四组合 `htmlLang`）。`evidence/` 在 docs 本地文档区，不进 git。

## 边界与豁免（判 CJK 命中是否违规时对照 `../prd.md` §6 / 根 CLAUDE.md「UI 文案双语纪律」）

- **不算违规**：聊天/persona 正文（产品数据）、纯逻辑串（`sanitizeFilename`/正则/object key/`Intl` 格式串）、代码注释里的中文（门②扫源文件，注释 CJK 需人工判豁免——见 manifest `exemptions`）。
- **算违规**：任何用户可见 UI chrome 文案的硬编码（中文→门②抓；英文→门③抓）。
- 门⑤只证 hydration 一致性与 `<html lang>`，**不证翻译完整性**（那归门④）——故门⑤在页面 body 仍在迁移中也必须绿。
