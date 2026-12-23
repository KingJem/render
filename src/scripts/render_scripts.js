function insert_visibility_info() {
    function get_body() {
        const body = document.getElementsByTagName('body')[0]
        return body
    }

    function insert_info(element) {
        // 不能用 offsetParent 判断：position: fixed 的元素没有 offsetParent，visibility: hidden 的反而有
        const is_visible = element.checkVisibility({checkVisibilityCSS: true})
        // 属性名沿用 GNE 的拼写 is_visiable，改成 is_visible 会导致 GNE 报 KeyError
        element.setAttribute('is_visiable', is_visible)
        // visibility: hidden 的元素仍占版面，也要写坐标：不少博客主题先隐藏正文再用动画显示，
        // 而 GNE 会跳过没有坐标的元素
        if (element.checkVisibility()) {
            const react = element.getBoundingClientRect()
            const coordinate = JSON.stringify(react)
            element.setAttribute('coordinate', coordinate)
        }
    }

    function iter_node(node) {
        const children = node.children
        insert_info(node)
        if (children.length !== 0) {
            for (const element of children) {
                iter_node(element)
            }
        }
    }

    function sizes() {
        let contentWidth = [...document.body.children].reduce(
                (a, el) => Math.max(a, el.getBoundingClientRect().right), 0)
            - document.body.getBoundingClientRect().x;

        return {
            windowWidth: document.documentElement.clientWidth,
            windowHeight: document.documentElement.clientHeight,
            pageWidth: Math.min(document.body.scrollWidth, contentWidth),
            pageHeight: document.body.scrollHeight,
            screenWidth: window.screen.width,
            screenHeight: window.screen.height,
            pageX: document.body.getBoundingClientRect().x,
            pageY: document.body.getBoundingClientRect().y,
            screenX: -window.screenX,
            screenY: -window.screenY - (window.outerHeight - window.innerHeight),
        }
    }

    function insert_page_info() {
        const page_info = sizes()
        const node = document.createElement('meta')
        node.setAttribute('name', 'page_visiability_info')
        node.setAttribute('page_info', JSON.stringify(page_info))
        document.getElementsByTagName('head')[0].appendChild(node)
    }

    insert_page_info()
    const body = get_body()
    iter_node(body)
}


module.exports = insert_visibility_info;
