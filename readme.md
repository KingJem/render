



## 基于视觉元素坐标的 Puppeteer 网页渲染服务



## 接口

| 接口 | 说明 |
| --- | --- |
| `POST /` | 返回渲染后的 HTML |
| `POST /meta_render` | 返回带元素坐标的 HTML，可直接交给 GNE（`use_visiable_info=True`） |
| `GET /health` | 健康检查 |

```bash
curl -X POST http://127.0.0.1:8001/meta_render -H 'Content-Type: application/json' -d '{"url": "https://example.com"}'
```

`/meta_render` 会给每个元素加上 `is_visiable`，可见元素再加上 `coordinate`（`getBoundingClientRect` 的 JSON）。

失败时返回 `{"status": "ERROR", "code": 状态码, "message": 原因}`，HTTP 状态码与 `code` 一致：

| 状态码 | 含义 |
| --- | --- |
| 400 | `url` 缺失、格式错误或不是 http/https |
| 403 | 目标是内网地址；确实需要时设置环境变量 `ALLOW_PRIVATE_NETWORK=true` |
| 502 | 目标站点无法访问（域名解析失败、拒绝连接等） |
| 503 | 浏览器不可用 |
| 504 | 页面加载超时（30 秒） |

## todo 
使用docker 部署render
puppeteer 使用cluster 模式进行渲染
sekiro 支持
puppeteer 浏览器优化

## 感谢
[bypass-paywalls-chrome](https://github.com/iamadamdev/bypass-paywalls-chrome)

[bypass-paywalls-tampermonkey](https://github.com/LegeBeker/bypass-paywalls-tampermonkey)

[RSSHub](https://github.com/DIYgod/RSSHub)

[GneRender](https://github.com/GeneralNewsExtractor/GneRender)
