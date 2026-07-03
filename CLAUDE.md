## 重要参考文件保存位置
1. 产品设计审核：docs/audit/cluade/
2. 前端UI设计：docs/reference/UI_design/
3. 项目架构文档：docs/core/
4. 产品设计功能文档：docs/persona_memory_v10/product
5. 产品设计技术栈选型:docs/persona_memory_v10/architecture
6. 部分历史任务实现文档：docs/logs/task_summary/

## Source Of Truth

Feishu input examples and external API calling examples live under `docs/reference/`. Read the relevant reference files before editing ingestion, parser, provider, or API-call behavior.

## 评测测试集目录锁定（data/）

根目录 `data/` 是评测测试集的唯一受锁目录（evaluation dataset root，由 `dataset.manifest.json` 的 checksum 绑定引用）。约束：

- 禁止直接移动、重命名或删除 `data/` 目录及其内容。
- 如确需变更，必须先解除对应评测数据的引用占用：检查并同步更新 `packages/eval-harness` 的数据集路径、`docs/persona_memory_v10/architecture/evaluation_module/` 下计划文档中的引用、以及历史 eval 报告对 dataset checksum 的引用，然后才能执行移动/删除。
- 数据集内容变更后必须重新生成 `dataset.manifest.json`（checksum 失配的评估运行结果一律无效）。

## External Provider Gate

Before starting implementation tasks, inspect the active `.env.local` provider settings and test every referenced external model endpoint. At minimum, provider-backed work must verify `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and`TEXT_API_KEY` when present or required. If any required provider is missing, unhealthy, unauthorized, or unreachable, pause implementation and ask the user for help instead of silently using mocks.

## Module README Discipline

Every direct module under `apps/` and `packages/` must maintain a local `README.md` that lists current code files, implemented business logic, dependencies, and consumers. After editing code under a module, verify that module's README is current and update it in the same change when inventory,behavior, dependencies, or consumers changed.

Every direct typescript source file under `apps/` and `packages/` must maintain a comment at the beginning of codes AND at the begining of each function. Reference docs/reference/comment_example.py as example.

## Testing policy
Ideally, the ONLY place that user need to fill free custom text input is `chatting`. Workspace, person, source, binding, commit, snapshot, document, and trace state must come from existing data modules, backend read models, selectors, or read-only trace views. Consequence: Use playwright to validate the UX flow, whenever user needs to fill a free custom input instead of specific form beyond this place, append a specific reason to docs/logs/logs.md, or fix it if you find it is a mistake.

## Browser Testing Policy

For UI-facing work, browser validation is part of the definition of done. This applies when editing or diagnosing `apps/web`, Next proxy routes, Fastify API routes used by the web app, or workspace flows such as Import, Roles, Profile Build, Profile Preview, Persona Chat, and Trace.

Use this escalation order:
1. Use Playwright or existing browser scripts when the check should be repeatable or headless, such as hydration checks or route smoke tests.
2. Use `computer-use` only when the task requires operating the user's actual Chrome UI and the in-app browser or Playwright cannot cover it.
3. Use `web-access` last for Chrome/CDP browser access that needs real Chrome state, login/session state, browser history, or fallback browser control.

For click/API failures shown in the UI, verify the full runtime path before reporting done:

- browser page state and visible error;
- same-origin Next proxy request when applicable;
- Product API route directly, using OpenAPI/curl when useful;
- service restart state when the route exists in code but not in the running process.

Do not treat unit tests, static inspection, or curl-only checks as sufficient evidence for UI behavior. If browser validation is skipped or blocked, state the reason and the fallback evidence in the final report.

## Postman API Testing Policy

For Product API, Next proxy, or API-backed workflow changes, Postman smoke coverage is part of the implementation checklist. This is especially required for Persona Chat, Profile Build, Import, Roles, Trace, and workspace lifecycle routes.

Use `docs/logs/postman/root.json` only as the baseline template. Do not edit `root.json` directly for module-specific or feature-specific additions. Instead:

1. Copy `docs/logs/postman/root.json` to `docs/logs/postman/version/{YYYYMMDDHHmm}-{summary}.json`.
2. Add the implemented module's API smoke cases to the copied versioned collection.
3. Keep collection variables generic, such as `baseUrl`, `workspaceId`, `sessionId`, `sourceDocumentId`, `profileBuildRunId`, and role ids.
4. Do not store provider keys, bearer tokens, DB URLs, Redis URLs, raw source text, or other secrets in Postman files.
5. When the implemented feature is Persona Chat, include Postman cases for every implemented chat API path, including success paths and expected typed error envelopes.

Postman checks complement, but do not replace, automated tests, browser validation, OpenAPI/curl checks, or provider readiness checks.

## UI Migration Risk Policy

UI迁移防漂移：UI状态绑定API/DTO并维护Screen-to-Contract Matrix进文档docs/persona_memory_v10/ui/；Chat功能中普通聊天不写长期记忆；Trace只读；Preview不含原始文档；日期/ID保持SSR稳定；

## Other User Preference

No mock final-chain gate:
- Final runtime UX/API/worker chain must not depend on hardcoded mock data, fake services, or in-memory happy-path shortcuts.
- Tests may mock only true system boundaries: external provider, time/randomness, filesystem when unavoidable.
- Do not mock internal modules, repositories, persona-core policies, API route handlers, or worker jobs.
- If external provider configuration is missing or unhealthy, pause provider-backed implementation and ask for user assistance instead of substituting mock responses.

Validation required before reporting done:
- Run provider availability check if the implemented slice touches provider-backed behavior.
- Run rg scans for TODO/FIXME/stub/placeholder/mock/fake/dummy in implementation files and explain any allowed test-only boundary mocks.
- Run pnpm typecheck, pnpm test, pnpm lint, and git diff --check.