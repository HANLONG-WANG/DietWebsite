# 提交骑行原文

每趟骑行调用一次 `POST /api/rides`。先通过 Sites 的 `get_site` 取得「余量」当前的 `current_live_url` 与 `siwc_bypass_bearer_token`，确认站点仅所有者可访问。凭据仅存于本次运行内，仅发给该站点，请关闭跨站重定向。

请求头使用 `OAI-Sites-Authorization: Bearer <本次令牌>` 和 `Content-Type: application/json`。JSON 只包含骑行日期 `day`（YYYY-MM-DD）、本趟 UUID `id` 和逐字保留空格与换行的非空原文 `text`。

```js
// site 为 get_site 返回的站点对象。每趟生成一次 id，重试沿用同一组参数。
async function submitRide(site, day, id, text) {
  const res = await fetch(new URL("/api/rides", site.current_live_url), {
    method: "POST",
    redirect: "error",
    headers: {
      "OAI-Sites-Authorization": "Bearer " + site.siwc_bypass_bearer_token,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ day, id, text })
  });
  if (!res.ok) throw new Error("提交失败 " + res.status + " " + await res.text());
  return await res.json();
}
```

成功创建时返回 HTTP 200，响应中的 day、id、text 与提交值一致，status 为 pending，result 为 null，images 为空。相同日期、编号和原文再次提交会返回现有记录，若已识别则 status 为 done。超时后用原参数重试。遇到 503 时沿用相同日期、编号和原文重试。409 表示编号与原文冲突、记录正在删除或站点尚未初始化，请按错误说明处理。

## 可复制的提示词

把我给出的每趟骑行原文逐字录入私有 Sites 站点「余量」（项目 appgprj_6af1ca93c9508191ab0ae90cbc98e925）。先调用 get_site 确认仅所有者可访问，使用本次令牌和 current_live_url，按本站 /ride-intake.md 提交。每趟按实际骑行日期生成一个 UUID，重试复用原日期和 UUID。仅提交原文，保留换行、数字和单位，跳过识别、摘要和图片上传。核对返回的日期、编号、原文和状态后，告诉我每趟的日期、编号和状态。令牌不要输出或保存。

骑行日期：〈填写〉
骑行原文：
〈原样粘贴〉
