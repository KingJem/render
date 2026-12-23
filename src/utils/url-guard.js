const dns = require('node:dns').promises;
const net = require('node:net');
const config = require('./config').value;
const RenderError = require('./render-error');

// 不允许访问的内网 / 保留地址。
// 198.18.0.0/15 故意不拦：Clash 等代理的 fake-ip 模式会把所有公网域名解析到这个网段。
const blockedAddresses = new net.BlockList();
[
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.0.0.0', 24],
    ['192.168.0.0', 16],
    ['224.0.0.0', 4],
    ['240.0.0.0', 4],
].forEach(([address, prefix]) => blockedAddresses.addSubnet(address, prefix, 'ipv4'));
[
    ['::', 127], // :: 和 ::1
    ['fc00::', 7],
    ['fe80::', 10],
    ['ff00::', 8],
].forEach(([address, prefix]) => blockedAddresses.addSubnet(address, prefix, 'ipv6'));

/**
 * 校验要渲染的地址，不合法时抛出 RenderError
 *
 * @param {string} url
 * @returns {Promise<void>}
 */
const assertUrlAllowed = async (url) => {
    if (typeof url !== 'string' || !url.trim()) {
        throw new RenderError(400, 'url is required');
    }

    let parsed;
    try {
        parsed = new URL(url);
    } catch (e) {
        throw new RenderError(400, 'url must be an absolute http(s) url');
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
        throw new RenderError(400, `unsupported protocol: ${parsed.protocol}`);
    }

    if (config.allowPrivateNetwork) {
        return;
    }

    const hostname = parsed.hostname.replace(/^\[|\]$/g, ''); // IPv6 地址去掉方括号
    let addresses;
    try {
        addresses = await dns.lookup(hostname, {all: true});
    } catch (e) {
        throw new RenderError(502, `cannot resolve host: ${hostname}`);
    }
    if (addresses.some(({address, family}) => blockedAddresses.check(address, family === 6 ? 'ipv6' : 'ipv4'))) {
        throw new RenderError(403, `private network address is not allowed: ${hostname}`);
    }
};

/**
 * 拦截页面后续的跳转（重定向、JS 跳转、iframe），避免公网地址跳到内网
 *
 * @param {import('puppeteer').Page} page
 * @returns {Promise<{blocked: RenderError | null}>} blocked 为主页面被拦截的原因
 */
const guardNavigation = async (page) => {
    const state = {blocked: null};

    await page.setRequestInterception(true);
    // puppeteer 会等 async 监听函数结束后再放行请求；带上优先级是为了和 block-resources 插件协作
    page.on('request', async (request) => {
        if (request.isNavigationRequest() && /^https?:/i.test(request.url())) {
            try {
                await assertUrlAllowed(request.url());
            } catch (e) {
                if (request.frame() === page.mainFrame()) {
                    state.blocked = e;
                }
                return request.abort('blockedbyclient', 1);
            }
        }
        return request.continue(request.continueRequestOverrides(), 0);
    });

    return state;
};

module.exports = {assertUrlAllowed, guardNavigation};
