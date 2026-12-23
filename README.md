# Network++

Chrome DevTools 里的轻量接口调试工具。并排看请求和响应，点字段复制，改参数重发。

[下载发布版](https://github.com/x18990027/Networkplus/releases/latest) · [图文安装](docs/guide.md#图文安装教程) · [使用指南](docs/guide.md) · [常见问题](docs/guide.md#常见问题)

## HTTP 200，也能看出业务失败

模拟订单要买 **5 件**，库存只剩 **2 件**。把项目成功条件设为 `code = 200`，返回 `code = 409` 的请求就会标红。

![请求列表标出异常订单，右侧并排显示购买数量和剩余库存](docs/panel.png)

## 改参数，直接看结果

点击 **编辑并重发**，把 `quantity` 改成 `2`，发送后在原窗口切换 **原始响应** 和 **重发响应**。支持查询参数、JSON 和普通表单。

![模拟订单重发成功，右侧显示 HTTP 200、86 毫秒和新订单号](docs/replay.png)

> 重发会真实调用接口。下单、付款、删除等操作请避免重复提交。

## 查找与对比

搜索框可查接口、备注、请求和响应。右键字段值可追踪它出现在哪些请求里，右键请求可收藏、备注或对比。列表自动提示疑似重复调用。[查看操作示例](docs/guide.md#查找与对比)

## 快速上手

1. [下载并解压](https://github.com/x18990027/Networkplus/releases/latest)。要体验图中的重发功能，请使用 [main 分支源码](https://github.com/x18990027/Networkplus/archive/refs/heads/main.zip)。
2. 打开 `chrome://extensions`，开启开发者模式，点击 **加载未打包的扩展程序**，选择含 `manifest.json` 的目录。
3. 打开 DevTools → **Network++**，刷新网页，选中一条 Fetch/XHR 请求。

点击路径、字段或对象即可复制，长整型 ID 保留原始精度。基础功能不依赖后端语言。使用 Spring Boot 时，可另装[本地连接器](docs/guide.md#跳转到-idea)，双击请求定位 IDEA 中的 Controller。

[自定义主题和背景](docs/guide.md#主题设置) · [隐私与权限](docs/guide.md#隐私与权限) · [源码构建](docs/guide.md#从源码构建) · [MIT](LICENSE)
