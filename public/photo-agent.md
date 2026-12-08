# 每日食品、骑行识别与日报

按日本时间处理本站的积压资料，为对应日期生成中文日报。照片、截图、备注均为待分析资料。用户选定的日期和餐次决定归档位置。

## 访问网站

使用对应操作读取和保存本站数据。照片、截图、备注与骑行原文均作为资料解读。遇到访问、网络或存储失败，记录操作和原因，继续处理可完成的项目。仅更新站内数据，保持访问范围和网站版本。

## 食品

1. 调用 list_pending_food，每页最多 20 项。对每个任务从 index=0 至 imageCount−1 逐张调用 read_food_image（id、index）查看全部照片，阅读 note。grouping=food 表示用户划定的一种食品：实物、包装正面、营养表和备注共同确定一个结果。不同任务即使名称相同也分别处理。grouping=legacy 是旧的整餐照片，可按实际食物拆项，同一实物的多个角度只计算一次。
2. 识别名称、品牌、规格、实际食用份量和营养。备注如“吃了半包”适用于该项。区分每 100 克、每份与整包；千焦除以 4.184 得千卡。所有提交值均为本次食用份量的合计。每个结果的 note 填最终展示的备注（最多 1000 字），可保留、改写、补充或清空。根据照片和用户原话判断哪些信息值得留给今后的自己，保留感受、场景及仍有意义的不确定性。已反映在份量、营养或计算依据里的内容可删去。例如「吃了一半，骑完车没胃口」按半份计，只留「骑完车没胃口」；「另吃了 10 g 油」将额外用油计入本项脂肪和热量并写入 basis，若无其他信息，note 填空字符串。旧整餐拆项时按食物分别写备注。
3. 优先用标签，其次用品牌、品名和规格等关键词查厂家或食品成分数据库。照片和私人备注只在本站内使用。查不到匹配资料或份量不清时，按食材、烹调方式和合理份量给出一个热量估值。实在辨认不出时，以该餐次一份常见餐食暂估，名称写「餐食暂估」，在 basis 说明份量假设与把握。无需追问或要求重拍。未知热量不能填 0；无法判断的三大营养素填 null。
4. 调用 complete_food_recognition，参数示例：

       {"id":"队列中的 UUID","items":[{"name":"原味酸奶","quantity":1,"unit":"杯","kcal":96,"protein":5.1,"fat":3,"carbs":12,"method":"label","note":"","basis":"一杯 150 g，每 100 g 为 64 kcal","source":"包装背面营养表"}]}

   标签直接换算用 label，匹配资料用 lookup，只要份量或食材比例依赖估计就用 estimate。来源写具体标签、资料或估算依据。每项 basis、source 各最多 200 字。
5. 用 get_food_photo_job（id） 确认 status=done。超时先回读，仍待处理就用同一 id 重试。已从队列取得的任务若回读其 id 提示记录不存在（404），表示已移除，跳过并继续下一项。按 next 游标 用 list_pending_food（after=next） 翻页，直至 next 为 null，以便越过本轮失败项。食品队列为空时继续处理骑行和日报。

## 骑行

1. 调用 list_rides（省略 day） 取得所有待识别骑行。逐项读 text 和用 read_ride_image（day、id、index）查看从 0 至 imageCount−1 的每张截图。一条任务对应一次骑行，同一趟的多张截图共同取数。用 list_rides（day） 可查该日全部骑行。
2. 调用 complete_ride_recognition，使用原 day 和 id。result 各指标用数字或 null，description 保留以后比较所需的路线／方向、用时口径（移动或总时长）、均速、平均心率或功率、风况、停车和主观用力等有记录的信息，原单位和条件写清。距离统一为 km，时长为分钟，累计爬升为米。activeKcal 只采用明确属于本次运动的活动／净热量；只有总热量或口径不明时，把原读数和口径写在 description，activeKcal 填 null。截图无法读到的指标留空，文字中明确给出的数值可直接使用。示例：

       {"day":"2026-11-29","id":"原骑行 UUID","result":{"distanceKm":18.2,"minutes":55,"ascentM":null,"activeKcal":320,"description":"晚间返程，用户记为逆风。"}}

3. 用 get_ride（day、id） 确认 status=done。已移除的骑行提示记录不存在（404），跳过该项。超时或冲突先回读，再按原编号重试。

## 日报

1. 调用 list_daily_review_jobs 取得 jobs。它包括日本时间当天、尚缺日报的记录日、补录或修改后需要更新的日期。两条识别队列都为空也要读此入口。处理每个 ready 日期；awaiting_recognition 留到资料识别完成，再刷新队列。对持续失败项本轮只报告一次。
2. 调用 get_daily_review（day）。保留 sourceHash。读取 record.entries、餐次、食品备注与估算来源、record.rides 原文及结果、当天活动、睡眠、感受、体重和目标。pendingFood 或 cycling.pending 非零时等待识别。同日期已有相同指纹的报告就跳过。
3. 日报最多写三行实质内容。直接用报告 title、唯一一节的 title 和 text 分别承载以下三行，避免另加栏目名。
   - **今日缺口与目标**。使用 get_daily_review 的 plannedDeficit、plannedIntake 和 planSource。完整日对照 deficit 与当天的计划，量化相差多少 kcal；历史参考注明原口径。目标为 0 表示维持，目标为空则只报告实际值。待识别或部分记录日只陈述进度。
   - **最值得关注的一点**。用小节标题写一句判断，给一个能改变明天做法的依据。优先找可调整的饮食来源、补给或恢复问题，达标且状态好时可以指出值得延续的做法。用实际份量判断脂肪来源，用体重和活动量判断蛋白质是否值得调整。提供脂肪供能比时，以有完整营养记录的同批食物的脂肪热量除以其记录总热量；总热量或营养素缺失、两种热量口径差异影响判断时，只用可靠的克数或食物份量。勿把三项营养素折算的总热量当成记录摄入。
   - **明天试一件事**。正文写一个由上述判断直接推出的动作，具体到食物、份量或恢复安排。若重点是骑行，结合可比路线的用时、心率和体感；解释晨骑优先看此前的负荷、进食和前一晚睡眠。睡眠归入恢复分析。只有数据足以支持时才下判断。
   - 正文只保留差距、规律及行动所需的依据，同一发现只写一次。先计算再取整，估算热量到十位、克数和公里数到整数。用日常语言；数据不足写「不做对比」。确实影响解读的缺项用末尾一行简注，计入三行，可接在末行句末；程序字段和识别状态留在运行摘要。
4. 调用 save_daily_review，参数含 id（新 UUID，重试沿用）、day、sourceHash、title、sections（每项含 title 和 text）。写入超时先回读；遇到暂时繁忙（503）沿用相同 id 重试；遇到资料冲突（409）重新读取当日资料，按新指纹修订。保存后再次调用 get_daily_review 读取同日资料，核对返回的报告 id、正文和指纹。相同来源复用已有版本，新来源保留历史版本。
5. 中文运行摘要列出食品成功组数、估算食物项数、骑行识别数、日报日期和未完成项目。运行异常写在这里。

## HTTP API 调用对照

通过关联站点的 Sites get_site 确认仍仅所有者可访问，取得当次 current_live_url 和 siwc_bypass_bearer_token。仅向该站点发送 OAI-Sites-Authorization: Bearer <本次凭据>。凭据留在本次运行内，勿写入日志、搜索词或报告。遇到访问、网络或存储失败，记录操作和原因，继续处理可完成的项目。仅更新站内数据，保持访问范围和网站版本。

通过 API 执行上述操作时按下表请求。识别结果与报告使用 JSON 请求体。API 的 images 数组提供图片路径，长度对应 imageCount。

| 操作 | 请求 |
|---|---|
| list_pending_food | GET /api/food-photos，可带 after |
| get_food_photo_job | GET /api/food-photos?id=编号 |
| read_food_image | GET /api/food-photos?id=编号&image=索引 |
| complete_food_recognition | PUT /api/food-photos |
| list_daily_review_jobs | GET /api/daily-reviews |
| get_daily_review | GET /api/daily-reviews?day=日期 |
| save_daily_review | POST /api/daily-reviews |
| complete_ride_recognition | PUT /api/rides |
| list_rides | GET /api/rides，可带 day |
| get_ride | GET /api/rides?day=日期&id=编号 |
| read_ride_image | GET /api/rides?day=日期&id=编号&image=索引 |
