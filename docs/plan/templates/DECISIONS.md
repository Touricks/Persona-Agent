---
schema: rd-document/v1
document: DECISIONS
task_manifest: SET_BY_EXECUTION_SKILL
document_status: draft
---

# <任务标题> — Decisions

> 本文件是任务级决策与批准的唯一索引。agent 可以整理候选、记录用户原话和锁定后的影响，但只有用户可以写入有效批准。

## 1. 未决事项

| ID | 待裁决问题 | 候选与取舍 | 所需证据 | 裁决者 | 截止点 |
|---|---|---|---|---|---|
| D-01 | <填写> | <填写> | <填写> | <user / role> | <实施前 / task ID 前> |

## 2. 人工裁决

| ID | 用户裁决 | 理由 / 原话摘要 | 证据位置 | 时间 |
|---|---|---|---|---|
| <D-xx> | <由用户明确给出> | <填写> | <消息、issue、文档或会议记录> | <YYYY-MM-DD HH:mm> |

## 3. 锁定决策

| ID | 锁定结论 | 来源裁决 | 影响范围 | 重新打开条件 |
|---|---|---|---|---|
| <LD-01> | <批准后从人工裁决整理> | <D-xx> | <文档、模块、任务> | <填写> |

## 4. 批准记录

- 当前任务状态：`<引用权威 execution manifest；不要在此建立第二份状态真值>`
- 批准人：`<必须是用户；未批准时留空>`
- 批准时间：`<YYYY-MM-DD HH:mm；未批准时留空>`
- 批准范围：`<文档版本 / commit / task 范围；未批准时留空>`
- 批准证据：`<用户明确批准的消息、issue 或签署记录；未批准时留空>`
- 附加批准门：Only a human may move awaiting_human_review to approved.

以下内容均不构成批准：agent 建议、reviewer 结论、测试通过、提交或合并、用户沉默。批准范围发生实质变化时，停止产品代码修改，在权威 manifest 进入相应等待状态，并请求用户批准新的明确 revision。
