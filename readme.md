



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

请求参数（JSON 或表单）：

| 参数 | 说明 |
| --- | --- |
| `url` | 必填，http/https 地址 |
| `wait_until` | 页面加载到什么程度算完成：`load`（默认）、`domcontentloaded`、`networkidle0`、`networkidle2` |
| `wait_for_selector` | 等这个 CSS 选择器对应的元素出现后再返回，适合正文由 JS 延迟加载的页面 |

`/meta_render` 会给每个元素加上 `is_visiable`（是否可见），占版面的元素再加上 `coordinate`（`getBoundingClientRect` 的 JSON）。

失败时返回 `{"status": "ERROR", "code": 状态码, "message": 原因}`，HTTP 状态码与 `code` 一致：

| 状态码 | 含义 |
| --- | --- |
| 400 | 参数错误，比如 `url` 缺失、格式错误或不是 http/https |
| 403 | 目标是内网地址；确实需要时设置环境变量 `ALLOW_PRIVATE_NETWORK=true` |
| 502 | 目标站点无法访问（域名解析失败、拒绝连接等） |
| 503 | 浏览器不可用 |
| 504 | 页面加载或等待元素超时（各 30 秒） |

## 运行

需要 Node.js 22.12 以上和 pnpm 10。

```bash
pnpm install
pnpm start      # 开发时用 pnpm dev，改代码自动重启
pnpm test       # 需要本机有 Chrome
```

环境变量（也可以写在 `.env` 里）：

| 变量 | 说明 |
| --- | --- |
| `PORT` | 监听端口，默认 8001 |
| `PUPPETEER_WS_ENDPOINT` | browserless 等远程浏览器的地址；不设置时在本机启动 Chrome |
| `CHROMIUM_EXECUTABLE_PATH` | 本机 Chrome 的路径；不设置时用 puppeteer 自己下载的 |
| `PROXY_URI` | 代理地址，只对本机启动的 Chrome 生效；远程浏览器的代理要在那一端配置 |
| `ALLOW_PRIVATE_NETWORK` | 设为 `true` 时允许渲染内网地址 |

### Docker

镜像里不带 Chrome，需要连接 browserless（`docker compose up -d` 可以启动一个）：

```bash
docker build -t render:test .
docker run -d -p 8001:8001 -e PUPPETEER_WS_ENDPOINT=ws://你的browserless地址:3000 render:test
```

K8s 部署见 `dep.yaml` 和 `k8s.yaml`，先把其中的 `PUPPETEER_WS_ENDPOINT` 改成实际地址。

## todo 
puppeteer 使用cluster 模式进行渲染
sekiro 支持
puppeteer 浏览器优化

## 感谢
[RSSHub](https://github.com/DIYgod/RSSHub)

[GneRender](https://github.com/GeneralNewsExtractor/GneRender)

## 许可证

[GPL-3.0](LICENSE)。坐标脚本改自 GneRender（GPL-3.0）；`logger.js`、`unify-proxy.js`、`puppeteer-utils.js` 来自 RSSHub，沿用其 [MIT 许可证](licenses/RSSHub-MIT.txt)。
