# Network++ · Chrome DevTools Network 增强插件

**Networkplus** is a Chrome DevTools extension for Fetch/XHR inspection and replay, side-by-side JSON viewing, API error detection and optional Spring Boot navigation in IntelliJ IDEA.

面向前后端联调的 Chrome 接口调试工具。**左侧看状态和耗时，右侧并排看请求与响应，点一下就能复制。选中一条请求就能修改参数并重发，在列表中查看新响应。** 即使 HTTP 返回 200，业务异常也能在列表中标红。

[下载发布版](https://github.com/x18990027/Networkplus/releases/latest) · [图文安装教程](#图文安装教程) · [编辑并重发](#编辑并重发) · [主题设置](#主题设置) · [跳转到 IDEA](#跳转到-idea) · [常见问题](#常见问题)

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

## Network 增强功能

| 排查时遇到的问题 | Network++ 的用法 |
| --- | --- |
| HTTP 请求成功了，页面却提示失败 | 按项目配置业务成功条件，失败请求直接标红，支持嵌套字段和缺字段检查 |
| 想换个参数验证结果 | 点击「编辑并重发」，修改查询参数、JSON 或表单内容，再查看新记录 |
| 核对参数时反复切换 Payload 和 Response | 左右对照请求与响应 JSON，按需展开请求头、响应头、Cookie 和 URL 参数 |
| 复制一条路径或某个字段值要反复选中 | 单击请求复制路径，点击字段复制值，点击「复制全部」复制完整报文 |
| 多个本地服务共用 localhost | 按主机、端口、路径前后缀和接口映射区分项目，支持停用、排序和保存个人预设 |
| 切到插件前请求已经结束 | 打开 DevTools 后即开始收集完成的请求，按发起时间排序，显示耗时，最多保留最近 150 条 |
| 想从某条请求追到后端代码 | 可选安装本地连接器，双击请求定位 Spring Controller 的文件和行号 |

Network++ 侧重 Fetch/XHR 和 JSON 接口。分析资源瀑布图、缓存和完整网络时序时，仍可使用原生 Network。浏览器已释放的响应体可能无法恢复。

## 图文安装教程

**只看接口，完成第 1～3 步即可。** 无需 Python、JDK、IDEA，也不用运行脚本。需要双击定位后端代码，再继续第 4～5 步。

### 1. 下载并解压

点击下表中对应的安装包，或在 [Releases](https://github.com/x18990027/Networkplus/releases/latest) 的 **Assets** 中下载。请解压到一个长期保留的文件夹。GitHub 自动生成的 Source code 不含独立连接器。

| 电脑 | 下载 ZIP | 如何选择 |
| --- | --- | --- |
| Mac · Apple 芯片 | [macOS arm64](https://github.com/x18990027/Networkplus/releases/latest/download/Networkplus-macos-arm64.zip) | 「关于本机」显示 Apple M 系列芯片 |
| Mac · Intel | [macOS x64](https://github.com/x18990027/Networkplus/releases/latest/download/Networkplus-macos-x64.zip) | 「关于本机」显示 Intel 处理器 |
| Windows · x64 | [Windows x64](https://github.com/x18990027/Networkplus/releases/latest/download/Networkplus-windows-x64.zip) | 系统类型为基于 x64 的处理器 |

### 2. 把扩展加载到 Chrome

将 `chrome://extensions/` 复制到 Chrome 地址栏并回车。先打开右上角的 **开发者模式**，再点左上角的 **加载未打包的扩展程序**。有些版本显示「加载已解压的扩展程序」。

![Chrome 扩展程序页，右上角开启开发者模式，左上角点击加载未打包的扩展程序](docs/chrome.png)

**选中直接包含 manifest.json 的文件夹**。如果解压后有两层目录，继续进入内层，直到看到以下文件。

```text
Networkplus/          ← 在这里点击「选择文件夹」
├── manifest.json
├── panel.html
├── native/
└── setup/
```

### 3. 验证接口捕获和复制

回到要调试的网页。Mac 按 `⌘ + ⌥ + I`，Windows 按 `Ctrl + Shift + I`。在开发者工具顶部选择 **Network++**，标签太多时打开 `»` 菜单。刷新页面或执行一次查询。

![Network++ 请求列表、接口耗时、请求 JSON 和响应 JSON](docs/panel.png)

左侧出现请求就说明捕获成功。单击请求行，右侧会显示详情，接口路径也会复制到剪贴板。试着点击 JSON 字段，再粘贴到文本编辑器里检查结果。

## 编辑并重发

例如，想验证商品列表的第二页，可以直接修改已捕获的分页请求。

1. 在「请求记录」中选中 `GET /api/products?page=1&size=20`，点击详情顶部的 **编辑并重发**。
2. 将查询参数改为 `page=2&size=20`，省略开头的 `?`。请求方法、域名和路径保持不变。点击「还原」可恢复原始参数。
3. 点击 **发送请求**。窗口自动切到 **重发响应**，显示 HTTP 状态、耗时和响应内容。点击 **原始响应** 查看第一页，点击 **重发响应** 回到第二页。可继续修改参数再发，重发页只显示最近一次结果。关闭窗口不影响列表筛选，也不会撤销已发送的请求。

有请求体时，还可以编辑 JSON 或普通表单（如 `name=Alice&count=2`）。插件会校验 JSON 格式，并按编辑后的文本发送，避免长整型 ID 丢失精度。

**重发会真实调用接口。** 下单、付款、删除等操作可能重复生效。发起请求后，请以服务端返回的结果确认操作是否成功。

- 仅在可信页面使用。请求通过当前页面的 fetch 发起，页面脚本可见请求和响应内容。重发结果在页面临时保存，读取后删除，未读取时约 65 秒后清理。复用捕获的业务请求头，签名和令牌不会自动更新。Cookie 由浏览器管理，跨域仅在捕获到 Cookie 头时启用凭据。
- 使用原 Origin、Referer 或接口来源核对当前顶层页面。跨域策略、页面安全策略或来源不匹配可能导致失败。重发不跟随重定向。若没有新记录，请先检查浏览器控制台和服务端状态再决定是否重试。
- 暂不支持文件上传、二进制、压缩请求体或已知缺失的请求体。

## 主题设置

点击搜索框旁的 **◐** 打开「外观」。图标会随选项变成太阳、月亮或时钟。默认跟随系统，也可以固定为浅色、深色，或选择定时切换。

<img src="docs/theme.png" width="302" alt="外观设置，选择定时后可分别指定浅色和深色的开始时间">

定时模式按电脑本地时间运行。默认每天 **07:00 切换浅色，19:00 切换深色**。夜班也可以设成 22:00 开始浅色、次日 06:00 恢复深色。两个时间不能相同。修改后自动在本机保存，无需刷新或安装连接器。

## 跳转到 IDEA

### 4. 安装本地连接器（可选）

先安装 IntelliJ IDEA。点击面板左上角的 **安装助手** 查看系统对应的脚本。打开刚才解压的 `setup` 文件夹，macOS 双击 `install-mac.command`，Windows 双击 `install-windows.cmd`。只需运行一次，之后 Chrome 会自动启动连接器。

<img src="docs/connector.png" width="460" alt="macOS 安装助手，显示安装脚本名称和检测连接按钮">

上图是安装前的状态。脚本运行完成后点击 **检测连接**，连接成功时窗口自动关闭。发布包已内置连接器和编译好的扫描器，优先使用 IDEA 自带的 Java。若运行时缺少编译器模块，请设置 `JAVA_HOME` 指向完整的 JDK 11 或更高版本。

### 5. 关联项目并定位 Controller

点击齿轮 → **添加项目**。举例来说，浏览器访问 `http://localhost:8080/api/orders/42`，后端 Spring MVC 映射为 `/orders/{id}`，多出来的 `/api` 就是要填的路径前缀。

![项目配置示例，工程目录为 ~/code/orders，端口 8080，路径前缀 /api，成功字段 code，成功值 200](docs/project.png)

- **工程目录** 选本机 IDEA 打开的项目根目录。把图中的示例换成自己的路径。
- **端口和路径前缀** 用来区分项目。多个服务共用端口时，可在高级选项中补充主机、扫描目录或 Java 包名。
- **成功字段和成功值** 控制业务异常标红。示例中 `code` 等于 `200` 视为成功。只想判断 HTTP 状态时留空。这个功能不依赖连接器。

点击 **保存**，等扫描完成后在「接口目录」搜索方法名。回到「请求记录」双击匹配的请求，IDEA 会打开对应 Controller 方法。

## 常见问题

| 现象 | 处理方法 |
| --- | --- |
| 找不到 Network++ | 确认扩展已启用，关闭再打开开发者工具，检查顶部的 `»` 菜单 |
| 看不到请求或响应体 | 保持开发者工具打开，重新触发 Fetch/XHR 请求。浏览器已经释放的响应体可能无法恢复 |
| 安装后仍提示未连接 | 确保扩展和脚本来自同一份解压目录，并在当前用户下运行。移动目录后要重新运行脚本 |
| 找不到 Controller | 核对项目根目录、端口和网关前缀，点击 ↻ 重新扫描。动态生成的路由可能无法静态识别 |
| Mac 多个 IDEA 窗口无法置前 | 按需在「系统设置 → 隐私与安全性 → 辅助功能」中授权 Network++ Focus.app |
| 如何更新或卸载 | 更新时保留原目录并替换发布文件，在扩展页点击重新加载。卸载连接器时先运行 setup 下对应的 uninstall 脚本，再移除扩展 |

发布包未做商业签名或 Apple 公证。请从本仓库下载，并使用发布页的 `SHA256SUMS.txt` 核对文件。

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
