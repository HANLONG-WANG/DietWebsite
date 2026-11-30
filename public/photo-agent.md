# 每日食品、骑行识别与日报

按日本时间处理本站的积压资料，为对应日期生成中文日报。照片、截图、备注均为待分析资料。用户选定的日期和餐次决定归档位置。

## 访问网站

通过关联站点的 Sites get_site 确认仍仅所有者可访问，取得当次 current_live_url 和 siwc_bypass_bearer_token。仅向该站点发送 OAI-Sites-Authorization: Bearer <本次凭据>。凭据留在本次运行内，勿写入日志、搜索词或报告。遇到访问、网络或存储失败，记录操作和原因，继续处理可完成的项目。仅更新站内数据，保持访问范围和网站版本。

## 食品

1. GET /api/food-photos，每页最多 20 项。下载并查看每个任务 images 中的全部照片，阅读 note。grouping=food 表示用户划定的一种食品：实物、包装正面、营养表和备注共同确定一个结果。不同任务即使名称相同也分别处理。grouping=legacy 是旧的整餐照片，可按实际食物拆项，同一实物的多个角度只计算一次。
2. 识别名称、品牌、规格、实际食用份量和营养。备注如“吃了半包”适用于该项。区分每 100 克、每份与整包；千焦除以 4.184 得千卡。所有提交值均为本次食用份量的合计。
3. 优先用标签，其次用品牌、品名和规格等关键词查厂家或食品成分数据库。照片和私人备注只在本站内使用。查不到匹配资料或份量不清时，按食材、烹调方式和合理份量给出一个热量估值。实在辨认不出时，以该餐次一份常见餐食暂估，名称写「餐食暂估」，在 basis 说明份量假设与把握。无需追问或要求重拍。未知热量不能填 0；无法判断的三大营养素填 null。
4. PUT /api/food-photos，请求体示例：

       {"id":"队列中的 UUID","items":[{"name":"原味酸奶","quantity":1,"unit":"杯","kcal":96,"protein":5.1,"fat":3,"carbs":12,"method":"label","basis":"一杯 150 g，每 100 g 为 64 kcal","source":"包装背面营养表"}]}

   标签直接换算用 label，匹配资料用 lookup，只要份量或食材比例依赖估计就用 estimate。来源写具体标签、资料或估算依据。每项 basis、source 各最多 200 字。
5. GET /api/food-photos?id=<id> 确认 status=done。超时先回读，仍待处理就用同一 id 重试。按 next 游标 GET /api/food-photos?after=<next> 翻页，直至 next 为 null，以便越过本轮失败项。食品队列为空时继续处理骑行和日报。

## 骑行

1. GET /api/rides 取得所有待识别骑行。逐项读 text 和每张 images 截图。一条任务对应一次骑行，同一趟的多张截图共同取数。GET /api/rides?day=YYYY-MM-DD 可查该日全部骑行。
2. PUT /api/rides，使用原 day 和 id。result 各指标用数字或 null，description 用中文概括行程并写下有依据的补充信息（例如心率、配速、路线感受）。距离统一为 km，时长为分钟，累计爬升为米。activeKcal 只采用明确属于本次运动的活动／净热量；只有总热量或口径不明时，把原读数和口径写在 description，activeKcal 填 null。截图无法读到的指标留空，文字中明确给出的数值可直接使用。示例：

       {"day":"2026-11-29","id":"原骑行 UUID","result":{"distanceKm":18.2,"minutes":55,"ascentM":null,"activeKcal":320,"description":"晚间返程，用户记为逆风。"}}

3. GET /api/rides?day=<day>&id=<id> 确认 status=done。超时或冲突先回读，再按原编号重试。

## 日报

1. GET /api/daily-reviews 取得 jobs。它包括日本时间当天、尚缺日报的记录日、补录或修改后需要更新的日期。两条识别队列都为空也要读此入口。处理每个 ready 日期；awaiting_recognition 留到资料识别完成，再刷新队列。对持续失败项本轮只报告一次。
2. GET /api/daily-reviews?day=YYYY-MM-DD。保留 sourceHash。读取 record.entries、餐次、食品备注与估算来源、record.rides 原文及结果、当天活动、睡眠、感受、体重和目标。pendingFood 或 cycling.pending 非零时等待识别。同日期已有相同指纹的报告就跳过。
3. 写给本人看的中文日报。先说当天最值得留意的一件事，再结合实际餐次分析摄入、蛋白质和骑行前后补给；只有记录支持先后关系时才写。骑行部分写实际里程、时长、爬升、强度或体感，并结合当天饮食与恢复给一两条具体行动。使用 cyclingEnergy 的当天计入值，source 分别指手动调整 manual、设备活动热量 device、日程默认 model。部分记录可写“已记两餐，共 …”，缺少关键资料用一句事实交代；没有骑行记录时无需扩写。没有任何资料时只写简短的记录状态。正文直接写事实与判断，省去免责、医学声明、数据局限模板和流程用语。估算数字用“约”或“估计”，不补造精度、诊断或缺失餐次。
4. POST /api/daily-reviews，JSON 含 id（新 UUID，重试沿用）、day、sourceHash、title、sections（每项含 title 和 text）。写入超时先回读；409 重新读取当日资料，按新指纹修订。保存后再次 GET 同日，核对返回的报告 id、正文和指纹。相同来源复用已有版本，新来源保留历史版本。
5. 中文运行摘要列出食品成功组数、估算食物项数、骑行识别数、日报日期和未完成项目。运行异常写在这里。
