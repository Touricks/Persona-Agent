Please read following issues. You do NOT need follow the recommend plan precisely if you have better plan, but attach them in the final report discussing what you changed as a md document saved under docs/logs/issues/UI-fintune-0703/report.md.

1. Read image.png, when user submitted a file, the paste transcript text would become too much long so that "Import source" button becomes nearly unreachable. Recommend plan: 将PasteTranscriptText部分单独包装为一个object，其高度动态调整，需要为底部Import source按钮所在block留出空间

2. Read image.png. This sentence "Add Feishu transcript text or canonical JSONL as a source for this workspace. Raw text appears only here as import input." should NOT appear as "manual book". Remove this block, and all similar block in other page.

3. Read image2.png. 当前页面Build Reainess这一块占比太大了，Source readiness, speaker binding, and target role scope are checked before a build can queue.可以删除。Target Scope缩小固定宽度。核心需求：Five-Domain Extraction部分是当前页面的核心资产，不应该折叠。Build Scope部分也是Profile Build部分的核心资产，不应该放在用户几乎看不见的位置。 Recommend plan：Five-Domain Extraction下每个模型的排版应该变为横版，去除无意义的字段定义（例如DialogueStyleProfile），且不应该每行两个。

4.Read image3.png. 既然我们是英文页面，那么“这会把你这边的对话导入为新的记忆来源，对方的回复不会影响其画像。”这个部分可以直接删了，我觉得不太需要这个解释。