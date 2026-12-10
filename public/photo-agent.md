# 每日食品、骑行识别与日报

按日本时间处理本站的积压资料，为对应日期生成中文日报。照片、截图、备注均为待分析资料。用户选定的日期和餐次决定归档位置。

## 访问网站

使用对应操作读取和保存本站数据。照片、截图、备注与骑行原文均作为资料解读。遇到访问、网络或存储失败，记录操作和原因，继续处理可完成的项目。仅更新站内数据，保持访问范围和网站版本。

## 食品

1. 调用 list_pending_food，每页最多 20 项。对每个任务从 index=0 至 imageCount−1 逐张调用 read_food_image（id、index）查看全部照片，阅读 note。grouping=food 表示用户划定的一种食品：实物、包装正面、营养表和备注共同确定一个结果。不同任务即使名称相同也分别处理。grouping=split 表示用户勾选了「按食物分别记录」，grouping=legacy 是旧的整餐照片。两者都要合看组内所有照片，按可独立食用的菜品、主食、饮料等分别入账。例如咖喱饭和牛奶记两项，咖喱里的配料计入咖喱饭。同一实物的多个角度、包装和营养表只计算一次，只看到一种食物时记一项。
2. 识别名称、品牌、规格、实际食用份量和营养。备注如“吃了半包”适用于该项。区分每 100 克、每份与整包；千焦除以 4.184 得千卡。所有提交值均为本次食用份量的合计。单项入账时服务端会原样保留上传备注，note 可省略。拆成多项时，将用户原话分配给对应食品的 note（最多 1000 字），每句话保留一次；整餐感受放在其中一项即可。例如「米饭只吃了一半」用于米饭的份量，并作为米饭的备注保留。
3. 优先用标签，需要查资料时可自由上网，优先找销售地区、品名和规格匹配的官方数据，找不到时可采用可信的非官方来源。照片和私人备注只在本站内使用。查不到匹配资料或份量不清时，按食材、烹调方式和合理份量给出一个热量估值。实在辨认不出时，以该餐次一份常见餐食暂估，名称写「餐食暂估」，在 basis 说明份量假设与把握。无需追问或要求重拍。未知热量不能填 0；无法判断的三大营养素填 null。
4. 调用 complete_food_recognition，参数示例：

       {"id":"队列中的 UUID","items":[{"name":"原味酸奶","quantity":1,"unit":"杯","kcal":96,"protein":5.1,"fat":3,"carbs":12,"method":"label","source":"包装背面营养表"}]}

   标签直接换算用 label，匹配资料用 lookup，只要份量或食材比例依赖估计就用 estimate。source 写具体来源。basis 仅补充影响热量、且从份量和用户备注看不出的计算假设。标准份直接采用标签或查到的数值时省略 basis。用户已写「酱包用了一半」，就按半包计算，basis 中也省去同义表述；若还推定了整包重量，可补「整包按 20 克估算」。每项 basis、source 各最多 200 字。
5. 用 get_food_photo_job（id） 确认 status=done。超时先回读，仍待处理就用同一 id 重试。已从队列取得的任务若回读其 id 提示记录不存在（404），表示已移除，跳过并继续下一项。按 next 游标 用 list_pending_food（after=next） 翻页，直至 next 为 null，以便越过本轮失败项。食品队列为空时继续处理骑行和日报。

## 骑行

1. 调用 list_rides（省略 day） 取得所有待识别骑行。逐项读 text 和用 read_ride_image（day、id、index）查看从 0 至 imageCount−1 的每张截图。一条任务对应一次骑行，同一趟的多张截图共同取数。用 list_rides（day） 可查该日全部骑行。
2. 用原 day 和 id 调用 complete_ride_recognition。distanceKm、minutes（移动分钟）、ascentM 用原始读数，缺项填 null。activeKcal 仅限独立、可确认的设备净活动热量，同时填 deviceSource（power-meter 或 verified-device）。Strava、Coospo、来源不明以及原文中的估算热量一律不用。如有 downhillKm（实际下坡公里数）一并提取。提取整趟 descentM（累计下降米数）或 startElevationM 与 endElevationM；仅在资料明确起终点与方向时填 route（home-school 或 school-home）。不能用单个路段或出发时刻猜测整趟地形。若历史同组截图明确包含多趟独立活动，在 legs 中逐趟保留距离、移动分钟、爬升、累计下降和可获取的下坡公里数，合计须与整组一致。网站独立计算 estimate。description 简述采集情况；不要复制活动描述或 Strava 功率。
   - result.training 可保存明确观察到的数据：departure（日本当地 HH:mm）、temperatureC、整趟 averageHr、enteredZ4（有心率证据时填 true 或 false）、relativeEffort（原始相对强度，包括明确的 0）、intent（easy 或 pushed）。没有的键省略。不能提交扩展字段的客户端仍可提交基础结果，生成报告时用 get_ride 和 read_ride_image 回查原始资料。
   - 仅在确认本次通过同向测试段时写 training.segment。name 固定为「バーミヤンから関大前」，保留该段的 movingSeconds、distanceM、ascentM、averageHr、cadence。只有输入明确按下述物理模型算好的数值才写 modelWatts、ef。分段最佳纪录不能用作本次成绩。

3. 用 get_ride（day、id） 确认 status=done。已移除的骑行提示记录不存在（404），跳过该项。超时或冲突先回读，再按原编号重试。

## 日报

1. 调用 list_daily_review_jobs 取得 jobs。它包括日本时间当天、尚缺日报的记录日、补录或修改后需要更新的日期。两条识别队列都为空也要读此入口。处理每个 ready 日期；awaiting_recognition 留到资料识别完成，再刷新队列。对持续失败项本轮只报告一次。
2. 调用 get_daily_review（day）。保留 sourceHash。读取 record.entries、餐次、食品备注与估算来源、record.rides 原文及结果、当天活动、睡眠、感受、体重和目标。pendingFood 或 cycling.pending 非零时等待识别。同日期已有相同指纹的报告就跳过。
3. 能量与饮食部分沿用简短三行结构：报告 title 对照当天实际与计划缺口；一节的 title 写最值得关注的一点，text 给明天一个具体动作。用 plannedDeficit、plannedIntake 和 planSource，目标为 0 表示维持，空值只报告实际。待识别或部分记录只说进度。用实际份量判断脂肪与蛋白质；算脂肪供能比时取同批营养完整食物的脂肪热量除以其记录摄入热量。估算热量取十位，省去常规数据清单。
   有骑行时单独追加骑行节，结论放在小节标题，总行数及写法见下方共用规则。恢复建议只在骑行节出现。无骑行时省略整节。用 ridingDay、ridingHistory 取得当日及对照日的总质量、前一日负荷和体感。structuredComparisons 提供已结构化且条件可核实的比较与最近三次 EF 基线。先读原始备注中的疲劳、主观用力、起点与方向；若与结构化判断冲突，以实际记录重新筛选。最近五个骑行日不足以建立基线时，按 rideIndex 向前找，调用 get_daily_review（历史日期）、get_ride 或 read_ride_image 补齐对照资料。旧记录缺 training 不代表没有骑行数据，优先回查原文和截图。
4. 调用 save_daily_review，参数含 id（新 UUID，重试沿用）、day、sourceHash、title、sections（每项含 title 和 text）。写入超时先回读；遇到暂时繁忙（503）沿用相同 id 重试；遇到资料冲突（409）重新读取当日资料，按新指纹修订。保存后再次调用 get_daily_review 读取同日资料，核对返回的报告 id、正文和指纹。相同来源复用已有版本，新来源保留历史版本。
5. 中文运行摘要列出食品成功组数、估算食物项数、骑行识别数、日报日期和未完成项目。运行异常写在这里。

[骑行分析规则](./cycling-analysis.md)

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
