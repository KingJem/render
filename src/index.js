const logger = require("./utils/logger");
const app = require('./utils/server');
const config = require('./utils/config').value;
const openBrowser = require('./utils/puppeteer');
const RenderError = require('./utils/render-error');
const {assertUrlAllowed, guardNavigation} = require('./utils/url-guard');
const insert_visibility_info_script = require('./scripts/render_scripts');


let browserPromise = null;

logger.info('PUPPETEER_WS_ENDPOINT is ' + config.puppeteerWSEndpoint)
logger.info('chromiumExecutablePath is ' + config.chromiumExecutablePath)


// stealth 等插件在页面创建时的初始化没有被 await，浏览器此时断开会变成未处理的 rejection 并让进程退出。
// 只忽略这一种，其它未处理的错误仍按 Node 默认行为退出。
process.on('unhandledRejection', (e) => {
    if (e && e.name === 'TargetCloseError') {
        logger.warn('ignored: ' + e.message);
        return;
    }
    throw e;
})


/**
 * 获取浏览器。并发请求共用同一个连接，断开后由下一次请求重新连接
 */
function getBrowser() {
    if (!browserPromise) {
        const current = openBrowser().then((browser) => {
            if (!browser.connected) {
                throw new Error('browser disconnected right after connecting');
            }
            browser.once('disconnected', () => {
                logger.warn('browser disconnected, will reconnect on next request');
                if (browserPromise === current) {
                    browserPromise = null;
                }
            });
            return browser;
        }).catch((e) => {
            if (browserPromise === current) {
                browserPromise = null;
            }
            throw new RenderError(503, 'browser is unavailable: ' + ((e && e.message) || e));
        });
        browserPromise = current;
    }
    return browserPromise;
}


async function renderPage(browser, url, flag) {
    const page = await browser.newPage()

    try {
        page.setDefaultNavigationTimeout(30000);
        const guard = await guardNavigation(page);
        try {
            await page.goto(url);
        } catch (e) {
            throw guard.blocked || e;
        }
        if (flag === 'meta_render') {
            await page.evaluate(insert_visibility_info_script);
        }
        return await page.content();
    } finally {
        // 连接已断开时 page.close() 会一直等不到响应
        if (browser.connected) {
            await page.close().catch((e) => logger.warn('close page failed: ' + e.message));
        }
    }
}


async function render(url, flag) {
    await assertUrlAllowed(url);

    for (let attempt = 1; ; attempt++) {
        const browser = await getBrowser();
        try {
            return await renderPage(browser, url, flag);
        } catch (e) {
            if (browser.connected) {
                throw e;
            }
            // 渲染途中浏览器断开（比如 browserless 会话到期），重连后重试一次
            if (attempt >= 2) {
                throw new RenderError(503, 'browser disconnected while rendering');
            }
            logger.warn('browser disconnected while rendering, retry ' + url);
        }
    }
}


function getErrorStatus(e) {
    if (e instanceof RenderError) {
        return e.status;
    }
    if (e.name === 'TimeoutError') {
        return 504;
    }
    if (/net::ERR_/.test(e.message)) {
        return 502;
    }
    return 500;
}


async function handleRender(req, res, flag) {
    const url = req.body.url;
    logger.info('current url is ' + url);

    try {
        res.send(await render(url, flag));
    } catch (e) {
        const status = getErrorStatus(e);
        logger.error(e.stack);
        res.status(status).send({'status': "ERROR", 'code': status, 'message': e.message});
    }
}


app.get('/health', async (req, res) => {
    res.send({'status': "OK", 'code': 200})
})

// 返回渲染后的 HTML
app.post('/', (req, res) => handleRender(req, res, 'render'))

// 返回带元素坐标和可见性的 HTML
app.post('/meta_render', (req, res) => handleRender(req, res, 'meta_render'))
