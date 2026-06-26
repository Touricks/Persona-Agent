`POST https://ark.cn-beijing.volces.com/api/v3/responses`

# Responses API: POST /responses

更新时间：2026-06-04

本文件是火山方舟 OpenAI-compatible Responses API 的项目内精简版契约，按 OpenAPI/Swagger 风格整理，供 coding agent 快速实现和测试。完整官方长文档已被压缩为本项目会用到的字段。

## 项目约定

- `TEXT_API_KEY`：Bearer API Key。
- `TEXT_BASE_URL`：OpenAI-compatible base URL，通常是 `https://ark.cn-beijing.volces.com/api/v3`。
- `TEXT_ENDPOINT_ID`：已开通 Responses API 和 `web_search` 的自定义 Endpoint ID，请作为 `model` 传入。
- 需要后续 `GET /responses/{response_id}` 或 `DELETE /responses/{response_id}` 时，创建请求必须设置 `store: true`。
- 本项目实测 `output_text` 可能为 `null`，解析文本时应从 `output[].content[]` 中读取 `type: output_text` 的内容。
- 验证 `web_search` 是否触发：检查 `output[]` 是否包含 `type: web_search_call`，并检查 `usage.tool_usage.web_search == 1`。

## OpenAPI 3.1 摘要

```yaml
openapi: 3.1.0
info:
  title: Volcano Ark Responses API
  version: "2026-06-04"
  description: Project subset for text generation with built-in web_search.

servers:
  - url: https://ark.cn-beijing.volces.com/api/v3

security:
  - bearerAuth: []

paths:
  /responses:
    post:
      operationId: createResponse
      summary: Create a model response
      description: Create a non-streaming or streaming response. This project primarily uses web_search.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/CreateResponseRequest"
            examples:
              webSearch:
                summary: Non-streaming web_search request
                value:
                  model: "${TEXT_ENDPOINT_ID}"
                  store: true
                  stream: false
                  tools:
                    - type: web_search
                      max_keyword: 2
                      limit: 10
                  input:
                    - role: user
                      content:
                        - type: input_text
                          text: "请使用联网搜索查询今天一条中文科技新闻，并回答标题、来源和URL。"
      responses:
        "200":
          description: Response object
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ResponseObject"
        "400":
          description: Invalid request body or incompatible options
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorObject"
        "401":
          description: Missing or invalid API key
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorObject"
        "403":
          description: Model or endpoint has no Responses API access
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorObject"
        "404":
          description: Model ID direct access disabled or endpoint not found
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorObject"

components:
  securitySchemes:
    bearerAuth:
      type: http
      scheme: bearer

  schemas:
    CreateResponseRequest:
      type: object
      required:
        - model
        - input
      properties:
        model:
          type: string
          description: Model ID or custom Endpoint ID. Project code should use TEXT_ENDPOINT_ID.
        input:
          oneOf:
            - type: string
              description: Treated as a user text message.
            - type: array
              items:
                $ref: "#/components/schemas/InputItem"
        instructions:
          type:
            - string
            - "null"
          description: System/developer instruction inserted before input. Do not combine with caching.
        previous_response_id:
          type:
            - string
            - "null"
          description: Previous response id for multi-turn continuation.
        store:
          type:
            - boolean
            - "null"
          default: true
          description: Store response so GET/DELETE can reference it later.
        stream:
          type:
            - boolean
            - "null"
          default: false
          description: true returns SSE events and ends with data [DONE].
        tools:
          type: array
          items:
            oneOf:
              - $ref: "#/components/schemas/WebSearchTool"
              - $ref: "#/components/schemas/FunctionTool"
        tool_choice:
          oneOf:
            - type: string
              enum: [none, auto, required]
            - type: object
          description: Supported by Doubao Seed 1.8/2.0 series. Defaults to auto when tools exist.
        max_tool_calls:
          type: integer
          minimum: 1
          maximum: 10
          description: Best-effort maximum tool-call rounds.
        max_output_tokens:
          type:
            - integer
            - "null"
        thinking:
          type: object
          properties:
            type:
              type: string
              enum: [enabled, disabled, auto]
        reasoning:
          type: object
          properties:
            effort:
              type: string
              enum: [minimal, low, medium, high, max]
        temperature:
          type:
            - number
            - "null"
          minimum: 0
          maximum: 2
          default: 1
          description: Some Seed 2.0 models ignore manual values.
        top_p:
          type:
            - number
            - "null"
          minimum: 0
          maximum: 1
          default: 0.7
          description: Some Seed 2.0 models force 0.95.
        text:
          type: object
          properties:
            format:
              oneOf:
                - $ref: "#/components/schemas/TextFormat"
                - $ref: "#/components/schemas/JsonObjectFormat"
                - $ref: "#/components/schemas/JsonSchemaFormat"
        include:
          type: array
          items:
            type: string
            enum:
              - reasoning.encrypted_content

    InputItem:
      type: object
      required:
        - role
        - content
      properties:
        role:
          type: string
          enum: [user, system, developer, assistant]
        content:
          oneOf:
            - type: string
            - type: array
              items:
                $ref: "#/components/schemas/InputContent"
        type:
          type: string
          description: Optional item type. Usually omitted for normal messages.
        partial:
          type: boolean
          description: Use only for assistant continuation mode.

    InputContent:
      oneOf:
        - $ref: "#/components/schemas/InputText"
        - $ref: "#/components/schemas/InputImage"
        - $ref: "#/components/schemas/InputFile"

    InputText:
      type: object
      required:
        - type
        - text
      properties:
        type:
          type: string
          const: input_text
        text:
          type: string

    InputImage:
      type: object
      required:
        - type
      properties:
        type:
          type: string
          const: input_image
        image_url:
          type: string
        file_id:
          type: string
        detail:
          type: string
          enum: [low, high, auto]
      description: Provide either image_url or file_id.

    InputFile:
      type: object
      required:
        - type
      properties:
        type:
          type: string
          const: input_file
        file_id:
          type: string
        file_url:
          type: string
        file_data:
          type: string
        filename:
          type: string
      description: Provide one of file_id, file_url, or file_data. filename is required with file_data.

    WebSearchTool:
      type: object
      required:
        - type
      properties:
        type:
          type: string
          const: web_search
        sources:
          type: array
          items:
            type: string
            enum: [toutiao, douyin, moji]
          description: "Optional extra sources: Toutiao, Douyin Baike, Moji Weather."
        limit:
          type: integer
          minimum: 1
          maximum: 50
          default: 10
          description: Maximum recalled search results per round. Single search returns up to 20.
        max_keyword:
          type: integer
          minimum: 1
          maximum: 50
          description: Maximum parallel search keywords per tool round.
        user_location:
          $ref: "#/components/schemas/UserLocation"

    UserLocation:
      type: object
      properties:
        type:
          type: string
          enum: [approximate]
        country:
          type: string
        region:
          type: string
        city:
          type: string
      description: If type is set, at least one of country, region, or city should be valid.

    FunctionTool:
      type: object
      required:
        - type
        - name
        - parameters
      properties:
        type:
          type: string
          const: function
        name:
          type: string
        description:
          type: string
        parameters:
          type: object
          description: JSON Schema object.
        strict:
          type: boolean
          default: true

    TextFormat:
      type: object
      required: [type]
      properties:
        type:
          type: string
          const: text

    JsonObjectFormat:
      type: object
      required: [type]
      properties:
        type:
          type: string
          const: json_object

    JsonSchemaFormat:
      type: object
      required:
        - type
        - name
        - schema
      properties:
        type:
          type: string
          const: json_schema
        name:
          type: string
        schema:
          type: object
        description:
          type:
            - string
            - "null"
        strict:
          type:
            - boolean
            - "null"
          default: false

    ResponseObject:
      type: object
      required:
        - id
        - object
        - status
        - model
        - output
      properties:
        id:
          type: string
          examples: [resp_...]
        object:
          type: string
          const: response
        created_at:
          type: integer
        status:
          type: string
          enum: [completed, failed, in_progress, incomplete]
        model:
          type: string
        output_text:
          type:
            - string
            - "null"
          description: May be null. Prefer parsing output[].content[].text.
        output:
          type: array
          items:
            $ref: "#/components/schemas/OutputItem"
        usage:
          $ref: "#/components/schemas/Usage"
        tools:
          type: array
          items:
            type: object
        store:
          type: boolean
        expire_at:
          type: integer
        error:
          oneOf:
            - $ref: "#/components/schemas/ErrorDetail"
            - type: "null"

    OutputItem:
      type: object
      required:
        - type
      properties:
        type:
          type: string
          enum: [message, reasoning, web_search_call, function_call]
        status:
          type: string
        role:
          type: string
          enum: [assistant]
        content:
          type: array
          items:
            $ref: "#/components/schemas/OutputContent"
        action:
          type: object
          properties:
            type:
              type: string
            query:
              type: string
        summary:
          type: array
          items:
            type: object
        id:
          type: string
      additionalProperties: true

    OutputContent:
      type: object
      properties:
        type:
          type: string
          enum: [output_text]
        text:
          type: string
        annotations:
          type: array
          items:
            $ref: "#/components/schemas/UrlCitation"

    UrlCitation:
      type: object
      properties:
        type:
          type: string
          const: url_citation
        title:
          type: string
        url:
          type: string
        site_name:
          type: string
        publish_time:
          type: string
        summary:
          type: string

    Usage:
      type: object
      properties:
        input_tokens:
          type: integer
        output_tokens:
          type: integer
        total_tokens:
          type: integer
        output_tokens_details:
          type: object
          properties:
            reasoning_tokens:
              type: integer
        tool_usage:
          type: object
          properties:
            web_search:
              type: integer
        tool_usage_details:
          type: object
          properties:
            web_search:
              type: object
              properties:
                search_engine:
                  type: integer

    ErrorObject:
      type: object
      properties:
        error:
          $ref: "#/components/schemas/ErrorDetail"

    ErrorDetail:
      type: object
      properties:
        code:
          type: string
        message:
          type: string
        param:
          type: string
        type:
          type: string
```

## 最小 cURL

```bash
set -a
source .env
set +a

base="${TEXT_BASE_URL%/}"
base="${base%/responses}"

curl -sS --location "$base/responses" \
  --header "Authorization: Bearer $TEXT_API_KEY" \
  --header "Content-Type: application/json" \
  --data "$(jq -n --arg model "$TEXT_ENDPOINT_ID" '{
    model: $model,
    store: true,
    stream: false,
    tools: [
      {
        type: "web_search",
        max_keyword: 2,
        limit: 10
      }
    ],
    input: [
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: "请使用联网搜索查询今天一条中文科技新闻，并回答标题、来源和URL。"
          }
        ]
      }
    ]
  }')"
```

## Agent 解析规则

1. POST 成功只看 HTTP 200 不够，还要检查 `status == "completed"`。
2. `web_search` 是否真的执行，看：

```jq
{
  output_types: [.output[]?.type],
  web_search_usage: .usage.tool_usage.web_search,
  web_search_engine_calls: .usage.tool_usage_details.web_search.search_engine
}
```

3. 取最终文本：

```jq
[
  .output[]?
  | select(.type == "message")
  | .content[]?
  | select(.type == "output_text")
  | .text
]
```

4. 取联网引用：

```jq
[
  .output[]?
  | select(.type == "message")
  | .content[]?
  | .annotations[]?
  | select(.type == "url_citation")
  | {title, url, site_name, publish_time}
]
```

## 实测成功样例

```json
{
  "status": "completed",
  "model": "doubao-seed-2-0-pro-260215",
  "output_types": ["reasoning", "web_search_call", "reasoning", "message"],
  "usage": {
    "tool_usage": {
      "web_search": 1
    },
    "tool_usage_details": {
      "web_search": {
        "search_engine": 1
      }
    }
  }
}
```

## 常见错误

| HTTP | code | 含义 | 处理 |
| --- | --- | --- | --- |
| 403 | `AccessDenied` | 当前 `model` 不支持 Responses API | 换成支持 Responses API 的文本 Endpoint ID |
| 404 | `InvalidEndpointOrModel.ModelIDAccessDisabled` | 当前账号不允许直接用 Model ID | 使用控制台创建的自定义 Endpoint ID |
| 401 | 任意鉴权错误 | API Key 缺失、无效或过期 | 检查 `TEXT_API_KEY`，不要在日志里打印真实 key |

## 与其他方法的衔接

- 创建后读取：见 `GET.md`，使用 `GET /responses/{response_id}`。
- 创建后删除：见 `DELETE.md`，使用 `DELETE /responses/{response_id}`。
