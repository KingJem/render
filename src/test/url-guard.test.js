process.env.ALLOW_PRIVATE_NETWORK = 'false';
process.env.PUPPETEER_WS_ENDPOINT = '';
process.env.NO_LOGFILES = '1';

const {test} = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const openBrowser = require('../utils/puppeteer');
const {assertUrlAllowed, guardNavigation} = require('../utils/url-guard');

test('拒绝缺失、格式错误和非 http(s) 的地址', async () => {
    for (const url of [undefined, '', ['http://1.1.1.1'], 'example.com', 'file:///etc/hosts', 'chrome://version']) {
        await assert.rejects(assertUrlAllowed(url), {status: 400}, String(url));
    }
});

test('拒绝各种写法的内网地址', async () => {
    for (const host of ['127.0.0.1', 'localhost', '0x7f000001', '2130706433', '10.1.2.3', '172.16.0.1',
        '192.168.1.1', '169.254.169.254', '100.100.100.200', '[::1]', '[::ffff:127.0.0.1]', '[fd00::1]']) {
        await assert.rejects(assertUrlAllowed(`http://${host}/`), {status: 403}, host);
    }
});

test('放行公网地址', async () => {
    await assertUrlAllowed('http://1.1.1.1/');
    await assertUrlAllowed('https://[2606:4700:4700::1111]/');
    // Clash fake-ip 网段，不能拦
    await assertUrlAllowed('http://198.18.0.1/');
});

test('页面跳转到内网时在发出请求前拦截', async (t) => {
    let hits = 0;
    const site = http.createServer((req, res) => {
        hits++;
        res.end('secret');
    });
    await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
    const browser = await openBrowser();
    t.after(async () => {
        await browser.close();
        site.close();
    });

    const page = await browser.newPage();
    const guard = await guardNavigation(page);
    await assert.rejects(page.goto(`http://127.0.0.1:${site.address().port}/`), /ERR_BLOCKED_BY_CLIENT/);
    assert.strictEqual(guard.blocked.status, 403);
    assert.strictEqual(hits, 0);
});
