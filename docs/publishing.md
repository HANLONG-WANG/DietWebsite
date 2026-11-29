# 发布交接

用户已于 2026-11-09 批准发布。站点已注册，ID 以 `.openai/hosting.json.project_id` 为准；后续必须复用该站点，不要再次创建。首次发布／后续更新流程：

1. 重新读取已安装 Sites 技能。已有站点使用 `get_site` 与源码写入凭据；不得重复注册或自行编造 ID。D1 绑定为 `DB`，照片存储的 R2 绑定为 `BUCKET`。
2. 保持站点 owner-private，确认无其他用户／群组访问。身份依赖 Sites dispatch 提供的可信 `oai-authenticated-user-id`；不要把 Worker 单独发布为可直连公共端点，不要自行开放匿名 audience。
3. 使用 source workflow helper 同步源码、完成尚未执行的检查和构建，打包。附带 Drizzle SQL 和元数据。不得把 `.wrangler`、`.sites-runtime`、`.env*` 或任何本地数据打包。
4. 原生私有发布并验证最终状态。登录后验证页面与 API、匿名拒绝、服务端持久化。正式身份与本地模拟身份分离。
5. 按 weekly-review.md 验证 unattended 服务访问，再配置每周一 09:00 Asia/Tokyo 复盘。调用 schedule 前重新 get_site 检查已关联自动任务，避免重复。

## 每周服务开关

仅在 **已确认 owner-private 且请求必须经过 Sites dispatch** 的部署上，通过原生环境变量工具设置 `WEEKLY_SERVICE_ENABLED=owner-private`，再部署对应版本。它允许被 Sites 认证的无浏览器身份服务访问 `/api/reviews`。该开关不是身份凭据，不能用它作为公共 Worker 的鉴权方案。

服务持有的 `siwc_bypass_bearer_token` 只能从 `get_site` 在每次任务执行时取得，通过 `OAI-Sites-Authorization` 发给同一个 Site，dispatch 消费并验证；凭据不得写入源码、页面、计划提示词或日志。

如果支持的工具不能在无人值守任务中取得服务访问权限，就保留统计小结和周报接口，将自动 AI 周报标记为尚未启用，不能声称已运行。
