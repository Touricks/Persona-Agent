`GET https://ark.cn-beijing.volces.com/api/v3/responses/{response_id}`

## 本项目实测链路：读取已创建的 Response

更新时间：2026-06-04

用途：根据 `POST /responses` 返回的 `id` 读取完整 response object。适合调试、补拉非流式结果、检查 `web_search` 是否实际调用。

前提：

- `.env` 中存在 `TEXT_API_KEY` 和 `TEXT_BASE_URL`。
- `response_id` 来自一次成功的 `POST /responses` 返回体 `.id`。
- 创建时建议显式设置 `store: true`，确保后续可以读取。

## cURL

```bash
set -a
source .env
set +a

base="${TEXT_BASE_URL%/}"
base="${base%/responses}"
response_id="resp_xxx"

curl -sS --location "$base/responses/$response_id" \
  --header "Authorization: Bearer $TEXT_API_KEY" \
  --header "Content-Type: application/json"
```

## 实测成功信号

本项目实测 `POST -> GET` 链路返回：

```json
{
  "id": "resp_...",
  "status": "completed",
  "model": "doubao-seed-2-0-pro-260215",
  "output_count": 4,
  "has_error": false
}
```

读取成功的关键判断：

- HTTP 状态码为 `200`。
- 返回体 `id` 与请求路径中的 `response_id` 一致。
- `status` 为 `completed`。
- `output` 中可看到 `web_search_call` 和最终 `message`。
- `usage.tool_usage.web_search` 为 `1` 时，说明联网搜索工具确实被调用。

## 常用解析

```bash
curl -sS --location "$base/responses/$response_id" \
  --header "Authorization: Bearer $TEXT_API_KEY" \
  --header "Content-Type: application/json" \
  | jq '{
      id,
      status,
      model,
      output_types: [.output[]?.type],
      web_search_usage: .usage.tool_usage.web_search,
      message_text: [
        .output[]?
        | select(.type == "message")
        | .content[]?
        | select(.type == "output_text")
        | .text
      ]
    }'
```

## 注意事项

- 非流式 response 的顶层 `output_text` 可能为 `null`，不要只依赖该字段。
- 删除后的 response 不应再作为可读取对象依赖；删除行为见 `DELETE.md`。
