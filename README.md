# Network++

在 Chrome DevTools 里查看接口请求，双击跳到 IntelliJ IDEA 中对应的 Spring Controller 方法。

## 快速开始

1. 下载并解压仓库，或运行 `git clone https://github.com/x18990027/Networkplus.git`。
2. 打开 `chrome://extensions`，开启开发者模式，点击「加载已解压的扩展程序」，选择包含 manifest.json 的目录。
3. 打开网页开发者工具，刷新页面，切换到 **Network++**。打开开发者工具后即开始记录，最多保留最近 150 条请求。

只查看请求无需安装连接器。单击一条请求即可复制路径，查看耗时、请求头、响应头、查询参数和 JSON。点击字段可复制值，也可以复制完整报文。

## 跳转到 IDEA

安装 Python 3.9+、JDK 17 和 IntelliJ IDEA。按系统从仓库根目录运行安装脚本。

| 系统 | 安装 | 卸载 |
| --- | --- | --- |
| macOS | `bash setup/install-mac.command` | `bash setup/uninstall-mac.command` |
| Windows | `setup\install-windows.cmd` | `setup\uninstall-windows.cmd` |

macOS 还需 Xcode 命令行工具。多窗口切换可能需要为 Network++ Focus.app 开启辅助功能权限。移动目录后请重新安装连接器。

在设置中点击「添加项目」。例如本地服务监听 8080，接口地址为 `http://localhost:8080/api/orders/42`，Controller 映射为 `/orders/{id}`，可填写以下配置。

| 配置 | 示例 |
| --- | --- |
| 项目名 | orders |
| 工程目录 | ~/code/orders |
| 端口 | 8080 |
| 路径前缀 | /api |
| 成功字段和成功值 | code 和 200 |

保存后重新扫描，双击请求即可定位。若多个项目使用相同路径，可补充主机、端口、路径后缀或限制扫描的 Java 包。动态生成的路由可能无法通过静态扫描定位。

## 数据与权限

初始项目列表为空。项目配置保存在浏览器本地，安装连接器后还会备份到本机用户目录。连接器通过 Native Messaging 读取工程配置、索引 Java 源码并打开 IDEA。请求内容在本机展示，可能包含 Cookie 和令牌，分享截图或复制报文前请脱敏。

## 测试

使用 Node.js 18+、Python 3 和 JDK 17 运行以下命令。

```sh
node tests/capture.cjs
node tests/projects.cjs
node tests/payloads.cjs
python3 tests/backup_test.py
python3 tests/native_test.py
```

## License

[MIT](LICENSE)
