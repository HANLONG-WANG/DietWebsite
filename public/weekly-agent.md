# 每周饮食与骑行复盘

回顾关联网站日本时间上周一至周日的饮食、骑行、其他活动、体重和感受，为本人写中文 AI 周报并保存。

1. 仅更新站内数据，保持网站版本和访问范围。
2. 调用 get_weekly_review（week），week 为上周一。保留 sourceHash。读取 stats.days 中每天的餐次、食物来源、备注、感受、睡眠、活动和 rides；stats.cycling.daily 按日期列出骑行数据，stats.cycling.totals 提供周累计和各指标有读数的次数。待识别的骑行先看文字，必要时用 list_rides（day）和 read_ride_image（day、id、index）读取对应截图。日报缺失的日期也纳入。energy.source 表示该日采用手动调整、设备活动热量或日程默认值。设备热量不与日程消耗相加。
3. 用 analysis 与 previousWeek 做同口径比较，围绕本周最影响骑行状态和减脂进度的一两项变化起笔。报告按趋势和原因组织。仅引用能解释趋势的日期、趟次或餐次，根据证据展开：
   - 对比两周有记录的骑行天数、趟数、里程、时长和爬升；指出差值和各指标覆盖趟数。再选同路线／同方向或负荷相近的重复骑行，对照用时、心率、功率或体感，区分总量增长与效率变化。结合连续骑行、恢复日、工作和睡眠解释波动；没有可比路线时，仍可评价负荷分布。textContinues 表示可按日期和编号回读骑行原文。
   - 对完整且有摄入记录的日期，用 completeIntake 的营养总量除以相应天数，给出日均蛋白质、脂肪、碳水克数及三者供能占比。比较两周覆盖天数，说明哪项变化对本周活动最重要。用 withRecordedRides 与 withoutRecordedRides 对照有骑行记录日与其余日期，关注反复出现的补给、饥饿或恢复模式。某项有缺值时报告已知量和具体覆盖，省去缺乏依据的比例。部分日可以提供线索，单列说明。
   - 写明完整摄入天数、累计能量差及按 7700 kcal/kg 折合的理论脂肪当量；部分日、空白日不外推。配合实测和平滑体重趋势，解释两条线索方向是否一致。有 predictionComparison 时区分当时资料回算的一周预测与实际称重。比较覆盖差异较大的两周时优先用完整日日均值，热量与秤重短期偏离只提出有记录支持的可能因素。
4. 以两三条由本周发现导出的下周行动收尾，说明什么场景做什么、下周看哪个指标。目标采用 profile.target。没有足够上周记录时写本周内部的变化；资料稀少时只展开能支持的判断。估算标约数，省去逐日流水账、通用免责和没有数据支撑的训练或体重结论。
5. 同周已有相同 sourceHash 和相同内容的 AI 周报则跳过。否则 调用 save_weekly_review，参数含 id（新 UUID，重试沿用）、week、sourceHash、title、sections（每项含 title 和 text）。超时先回读；遇到暂时繁忙（503）沿用相同 id 重试；遇到资料冲突（409）重新读取并按最新资料修订。保存后再次调用 get_weekly_review 读取同周资料，确认 id、正文和来源指纹。旧报告保留。权限或持久化失败，在运行摘要中指出失败步骤。

## HTTP API 调用对照

调用 Sites get_site 确认仍仅所有者可访问，取得当次 current_live_url 和 siwc_bypass_bearer_token。仅向该站点发送 OAI-Sites-Authorization: Bearer <本次凭据>。凭据不输出、不保存。仅更新数据，保持网站版本和访问范围。

通过 API 执行上述操作时按下表请求。识别结果与报告使用 JSON 请求体。API 的 images 数组提供图片路径，长度对应 imageCount。

| 操作 | 请求 |
|---|---|
| get_weekly_review | GET /api/reviews?week=周一日期 |
| save_weekly_review | POST /api/reviews |
| list_rides | GET /api/rides，可带 day |
| get_ride | GET /api/rides?day=日期&id=编号 |
| read_ride_image | GET /api/rides?day=日期&id=编号&image=索引 |
