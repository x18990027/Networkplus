# Network++

Chrome DevTools 的 API 调试面板。**左侧看状态和耗时，右侧并排看请求与响应，点一下就能复制。** 即使 HTTP 返回 200，业务异常也能在列表中标红。

[下载发布版](https://github.com/x18990027/Networkplus/releases/latest) · [安装说明](#安装) · [跳转到 IDEA](#跳转到-idea)

![示例请求返回 HTTP 200，但库存不足导致业务码为 409。左侧标红，右侧并排对照请求与响应。](https://raw.githubusercontent.com/x18990027/Networkplus/main/docs/panel.png)

截图使用模拟数据。请求购买 5 件商品，响应显示仅剩 2 件。为项目设置成功字段 `code` 和成功值 `200` 后，这条 HTTP 200、业务码 409 的请求会标红。

## 点哪里，复制什么？

| 单击位置 | 剪贴板内容 |
| --- | --- |
| 左侧请求行 | 选中请求并复制路径。例如 `/api/orders?page=2` 只复制 `/api/orders`，不带域名和查询参数 |
| JSON 字段名或值 | 点图中的 `sku` 或 `"BLUE-42"`，都会复制 `BLUE-42`，不带双引号 |
| 对象或数组的字段名 | 点响应里的 `data` 复制整个对象，点请求里的 `items` 复制整组商品 |
| 请求 JSON 或响应 JSON 的标题、复制全部 | 复制这一侧的完整报文 |
| 请求头、响应头、Cookie 或 URL 参数行 | 只复制该字段的值 |

JSON 报文中的长整型 ID 按原文显示和复制，避免末尾数字因 JavaScript 数值转换而改变。复制后面板会显示提示。

## 比日常切换 Network 标签更直观的地方

| 排查时遇到的问题 | Network++ 的用法 |
| --- | --- |
| HTTP 请求成功了，页面却提示失败 | 按项目配置业务成功条件，失败请求直接标红，支持嵌套字段和缺字段检查 |
| 核对参数时反复切换 Payload 和 Response | 左右对照请求与响应 JSON，按需展开请求头、响应头、Cookie 和 URL 参数 |
| 复制一条路径或某个字段值要反复选中 | 单击请求复制路径，点击字段复制值，点击「复制全部」复制完整报文 |
| 多个本地服务共用 localhost | 按主机、端口、路径前后缀和接口映射区分项目，支持停用、排序和保存个人预设 |
| 切到插件前请求已经结束 | 打开 DevTools 后即开始收集完成的请求，按发起时间排序，显示耗时，最多保留最近 150 条 |
| 想从某条请求追到后端代码 | 可选安装本地连接器，双击请求定位 Spring Controller 的文件和行号 |

Network++ 侧重 Fetch/XHR 和 JSON 接口。分析资源瀑布图、缓存和完整网络时序时，仍可使用原生 Network。浏览器已释放的响应体可能无法恢复。

## 安装

**只查看和复制接口数据，只需要 Chrome。无需 Python、JDK、IDEA 或安装脚本。**

1. 打开 [Releases](https://github.com/x18990027/Networkplus/releases/latest)，从 Assets 下载对应系统的 ZIP，解压到固定位置。仅查看请求也可以直接使用源码目录。
2. 打开 `chrome://extensions`，开启开发者模式，点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的目录。
3. 打开网页开发者工具，刷新网页，在 **Network++** 查看请求。首次使用项目列表为空，点击齿轮添加自己的项目。

## 跳转到 IDEA

**仅双击定位 Java 源码需要连接器。** 发布包内置独立可执行文件和编译好的扫描器。优先复用 IntelliJ IDEA 自带的 Java 运行时，无需安装 Python 或 Xcode。若运行时缺少 Java 编译器模块，请设置 JAVA_HOME 指向完整 JDK 11 或更高版本。

| 系统 | 下载文件 | 解压后双击一次 |
| --- | --- | --- |
| Mac Apple 芯片 | Networkplus-macos-arm64.zip | setup/install-mac.command |
| Mac Intel 芯片 | Networkplus-macos-x64.zip | setup/install-mac.command |
| Windows x64 | Networkplus-windows-x64.zip | setup/install-windows.cmd |

请选择对应平台的发布包。GitHub 自动生成的 Source code 不含可执行文件。连接器按当前用户注册，由 Chrome 自动启动。移动目录后重新安装。卸载时运行同目录下的 uninstall 脚本。Mac 多窗口置前可按需为 Network++ Focus.app 授予辅助功能权限。发布包未做商业签名或 Apple 公证，系统可能提示确认来源。

在设置中添加项目，填写 IDEA 工程根目录。举例来说，浏览器访问 `http://localhost:8080/api/orders/42`，Controller 映射为 `/orders/{id}`，就填写端口 `8080`、路径前缀 `/api`。保存后重新扫描，双击请求定位。扫描目录和包名可进一步缩小范围。动态路由可能无法通过静态扫描定位。

## 隐私与权限

项目配置保存在浏览器本地，安装连接器后还会备份到当前用户目录。连接器通过 Native Messaging 接收工程配置、索引本地 Java 源码并打开 IDEA。请求报文在本机展示，可能包含 Cookie 和令牌，请在截图和分享前脱敏。

## 从源码构建

构建者需要 Python 3.12、JDK 17，macOS 还需 Xcode 命令行工具。分别在目标系统运行以下命令。构建流程见 [GitHub Actions](.github/workflows/package.yml)。

```sh
python -m pip install pyinstaller==6.22.3
python build.py
```

将生成的 ZIP 路径作为参数传给 `python tests/bundle.py` 可验证连接器。其他测试使用 Node.js 18+ 和 Python 运行 tests 下的 cjs 和 *_test.py 文件。

[MIT License](LICENSE)
