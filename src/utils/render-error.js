/**
 * 带 HTTP 状态码的渲染错误，接口层直接用 status 作为响应码
 */
class RenderError extends Error {
    constructor(status, message) {
        super(message);
        this.name = 'RenderError';
        this.status = status;
    }
}

module.exports = RenderError;
