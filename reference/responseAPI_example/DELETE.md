`DELETE https://ark.cn-beijing.volces.com/api/v3/responses/{response_id}`

## 本项目实测链路：删除已创建的 Response

更新时间：2026-06-04

用途：删除已存储的 response object。适合清理测试数据，或在不需要保留模型输出时减少后续误引用。

前提：

- `.env` 中存在 `TEXT_API_KEY` 和 `TEXT_BASE_URL`。
- `response_id` 来自一次成功的 `POST /responses` 返回体 `.id`。
- 确认该 response 不再需要被 `GET` 读取。

## cURL

```bash
set -a
source .env
set +a

base="${TEXT_BASE_URL%/}"
base="${base%/responses}"
response_id="resp_xxx"

curl -sS --request DELETE --location "$base/responses/$response_id" \
  --header "Authorization: Bearer $TEXT_API_KEY" \
  --header "Content-Type: application/json"
```

## 实测成功信号

本项目实测 `POST -> GET -> DELETE` 链路中，删除返回：

```json
{
  "id": "resp_...",
  "object": "response",
  "deleted": true
}
```

删除成功的关键判断：

- HTTP 状态码为 `200`。
- 返回体 `id` 与请求路径中的 `response_id` 一致。
- `deleted` 为 `true`。

## 安全建议

- 仅删除测试 response 或确认不再需要追溯的 response。
- 调试链路时建议每次先创建一个新的 response，再用这个新 `id` 做 `GET` 和 `DELETE` 验证，避免误删仍需保留的结果。
