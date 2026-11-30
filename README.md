# 朝夕食记

手机、平板和电脑均可使用的个人饮食与体重记录网站。源码位于本目录。用户已于 2026-11-09 批准发布为仅所有者可访问的 Sites 网站；站点 ID 记录在 `.openai/hosting.json`。线上地址：https://yuliang-daily-balance.wanghanlong2003422.chatgpt.site 。发布与自动任务的实际状态以 Sites 为准。

## 本地使用

需要 Node.js 22.13+。首次安装使用 Sites 提供的 `install-dependencies.mjs`，或执行 `npm ci`。若系统 npm 缓存不可写，设置 `npm_config_cache=/tmp/diet-npm-cache`。

```sh
npm run build
for file in drizzle/*.sql; do
  node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file "$file" || break
done
npm run dev
```

上述循环用于新数据库。已有本地数据库只执行尚未应用的 SQL，按文件编号顺序。预览地址以启动输出为准，默认 http://127.0.0.1:5173 。点击登录使用 starter 内置的本地测试身份；这不是正式 ChatGPT 登录，模拟身份不会进入生产构建。

```sh
npm run test
npm run typecheck
npm run build
```

## 功能

- 四种 PDF 日程、两种高活动日午餐，以及休息／其他日。模板选择和实际摄入分离。
- 食物库、份量换算、手动热量、未知营养值、常用食品、常用餐、复制昨天、日期补录。
- 按餐确认、部分／完整日状态、活动替换、睡眠、感受及备注。
- 每次称重原样保存，按真实日期间隔平滑，未来消耗随体重更新。
- 最近习惯与 PDF 计划对照、消耗误差情景范围、达到低于目标体重的估计。
- 完整日统计小结及 AI 周报接收接口；来源指纹、旧报告过期提醒和历史版本。
- 服务端 D1 持久化；乐观并发版本防止跨设备覆盖；失败草稿在当前浏览器恢复；完整 JSON 导出／导入。
- 未登录的 API 返回 401；记录绑定网站所有者，另一用户返回 403。所有者唯一性由生产 Sites 私有访问策略进一步保证。

## 计算依据

食谱数据来自用户的《减脂饮食手册_修订执行版.pdf》（2026.10.19 更新）。模板合计分别为 1603、2025/2075、1482、1458 kcal。保留 PDF 对特定份量的行级取整。未定量的煎油、酱汁及可乐不自动生成已食记录。用户输入的总热量不强制等于三大营养素换算结果。

静息消耗用 Mifflin–St Jeor；活动以 PDF 105 kg 为基准线性缩放。骑行消耗覆盖模式默认值；Yamato 550 kcal 拆为基础生活 250 + 5 小时工作 300 kcal，是用于时长修正的透明假设。休息日基础活动 250 kcal 也是假设，可用额外活动调整。

每个已记录日保存体重、身高、年龄、性别、校准量和模型版本的快照；后续称重与资料变动不会追溯重写。编辑历史活动则使用原快照重算。

体重趋势：按实际测量间隔指数平滑，时间常数 7 天；首个实测作为趋势起点，不制造缺测日实测或“7 日平均”。PDF 105 kg 仅为起点参考，不伪造为称重记录。

预测是**简化、随体重变化的能量情景模型**，不是完整 NIDDK 生理模型。每日消耗随体重递减，能量差暂按 7700 kcal/kg 换算；未建模水分、糖原及身体组成。消耗 ±10% 或 ±20% 生成情景范围，不称为统计置信区间。未来最多模拟 365 天；数据不足不预测实际习惯；无下降／范围不稳定不强给日期。含休息日的周计划没有完整食谱，PDF 情景会明确暂停。

校准条件：最近 28 天至少 21 个完整日、6 次称重、跨度至少 21 天，称重区间完整率至少 80%。仅采用差异的 35%，限制 ±200 kcal/day，可关闭。不把所有偏差解释成代谢下降。

研究背景：https://www.niddk.nih.gov/research-funding/at-niddk/labs-branches/laboratory-biological-modeling/integrative-physiology-section/research/body-weight-planner

## 发布与每周复盘

请见 [docs/publishing.md](docs/publishing.md) 和 [docs/weekly-review.md](docs/weekly-review.md)。用户已批准发布。首次发布需要实测真实 ChatGPT 登录、仅所有者访问和云端数据读写；本地预览无法验证托管平台的真实授权边界。

生产库初始为空，本地测试数据不会上传；如需转移真实预览记录，应由用户通过备份导入。未使用第三方分析或广告服务。

## 拍照记饮食

在指定日期的餐次卡片中点击「拍照记录」，可用手机后置相机拍摄，也可从相册选择，预览后一起上传。每餐逐项添加食品，每项可选 1–4 张照片和备注，食品名称由 agent 识别。原图经浏览器转成 JPEG 存入私有 R2；D1 保存任务，识别完成后按原日期和餐次写入可编辑的饮食记录。待识别照片不会计入摄入。关联站点的定时任务可读取 [照片入账协议](public/photo-agent.md)，正式站点路径为 `/photo-agent.md`。使用与每周复盘相同的所有者私有服务访问。

## 骑行、日报和周报

在日程面板按日期记录每趟骑行，可提交文字、截图或两者。识别结果保留距离、分钟、爬升与设备活动热量。当天消耗优先采用手动调整，其次采用所有骑行都有活动热量时的设备合计，否则使用日程默认值。设备活动热量按实值计入当天。备份包含骑行文字、识别指标及截图引用，图像文件保存在本站私有 R2。

日报入口按日期查看 AI 报告；周报按天读取骑行，展示每项指标的合计与覆盖趟数。两个报告都保留历史版本。[两份可复制的定时任务指示](docs/automation-prompts.md)分别引用[每日协议](public/photo-agent.md)和[每周协议](public/weekly-agent.md)。
