process.env.PUPPETEER_WS_ENDPOINT = '';
process.env.NO_LOGFILES = '1';

const {test, before, after} = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const {spawn} = require('node:child_process');
const openBrowser = require('../utils/puppeteer');

const PAGE = `<!doctype html><title>t</title>
<script>const node = 1, body = 2, children = 3</script>
<p id="normal">text</p>
<div id="fixed" style="position: fixed; top: 0">fixed</div>
<div id="hidden" style="visibility: hidden">hidden</div>
<div id="none" style="display: none">none</div>
<script>setTimeout(() => document.body.append(Object.assign(document.createElement('i'), {id: 'late'})), 1000)</script>`;

let site, proxy, browser, service, serviceUrl;
let connections = 0;
const sockets = new Set();

const listen = (server) => new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
});

const render = async (body, route = '/') => {
    const res = await fetch(serviceUrl + route, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(body),
    });
    return {status: res.status, text: await res.text()};
};

const pageUrl = (route = '/') => `http://127.0.0.1:${site.address().port}${route}`;

before(async () => {
    site = http.createServer((req, res) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        setTimeout(() => res.end(PAGE), req.url === '/slow' ? 1000 : 0);
    });
    await listen(site);

    // 服务经过这个转发连接浏览器，掐断连接就能模拟 browserless 会话到期
    browser = await openBrowser();
    const endpoint = new URL(browser.wsEndpoint());
    const browserPort = endpoint.port;
    proxy = net.createServer((client) => {
        connections++;
        const upstream = net.connect(browserPort, '127.0.0.1');
        for (const [a, b] of [[client, upstream], [upstream, client]]) {
            sockets.add(a);
            a.on('error', () => {});
            a.on('close', () => {
                sockets.delete(a);
                b.destroy();
            });
            a.pipe(b);
        }
    });
    endpoint.port = await listen(proxy);

    const placeholder = net.createServer();
    const port = await listen(placeholder);
    await new Promise((resolve) => placeholder.close(resolve));
    serviceUrl = `http://127.0.0.1:${port}`;
    service = spawn(process.execPath, [path.resolve(__dirname, '../index.js')], {
        env: {...process.env, PORT: port, PUPPETEER_WS_ENDPOINT: endpoint.href, ALLOW_PRIVATE_NETWORK: 'true'},
        stdio: 'ignore',
    });
    for (let i = 0; ; i++) {
        try {
            await fetch(serviceUrl + '/health', {signal: AbortSignal.timeout(1000)});
            break;
        } catch (e) {
            if (i >= 50) throw e;
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
    }
});

after(async () => {
    if (service) service.kill();
    if (browser) await browser.close();
    if (proxy) proxy.close();
    if (site) site.close();
});

test('并发的首批请求共用一个浏览器连接', async () => {
    const results = await Promise.all([1, 2, 3, 4].map(() => render({url: pageUrl()})));
    assert.deepStrictEqual(results.map((r) => r.status), [200, 200, 200, 200]);
    assert.strictEqual(connections, 1);
    assert.doesNotMatch(results[0].text, /coordinate=/);
});

test('/meta_render 返回坐标和可见性', async () => {
    const {status, text} = await render({url: pageUrl()}, '/meta_render');
    assert.strictEqual(status, 200);
    assert.match(text, /name="page_visiability_info"/);
    const tag = (id) => text.match(new RegExp(`<\\w+ id="${id}"[^>]*>`))[0];
    for (const id of ['normal', 'fixed']) {
        assert.match(tag(id), /is_visiable="true" coordinate="/, id);
    }
    // 不可见但占版面的有坐标，display: none 的没有
    assert.match(tag('hidden'), /is_visiable="false" coordinate="/);
    assert.match(tag('none'), /is_visiable="false"/);
    assert.doesNotMatch(tag('none'), /coordinate=/);
});

test('wait_for_selector 能等到延迟加载的内容', async () => {
    assert.doesNotMatch((await render({url: pageUrl()})).text, /<i id="late">/);
    assert.match((await render({url: pageUrl(), wait_for_selector: '#late'})).text, /<i id="late">/);
});

test('失败时返回对应的状态码', async () => {
    const cases = [
        [400, {}],
        [400, {url: 'file:///etc/hosts'}],
        [400, {url: pageUrl(), wait_until: 'forever'}],
        [400, {url: pageUrl(), wait_for_selector: ''}],
        [400, {url: pageUrl(), wait_for_selector: 'p['}],
        [502, {url: 'http://nope.invalid/'}],
    ];
    for (const [status, body] of cases) {
        const res = await render(body);
        assert.strictEqual(res.status, status, JSON.stringify(body) + res.text);
        assert.strictEqual(JSON.parse(res.text).code, status);
    }
});

test('渲染途中断线会重连并重试', async () => {
    const connectionsBefore = connections;
    const pending = render({url: pageUrl('/slow')});
    await new Promise((resolve) => setTimeout(resolve, 500));
    sockets.forEach((socket) => socket.destroy());
    assert.strictEqual((await pending).status, 200);
    assert.strictEqual(connections, connectionsBefore + 1);
});
