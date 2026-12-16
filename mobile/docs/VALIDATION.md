# 验证与上线清单

[回到首页](../README.md)　·　[部署](SETUP.md)　·　[隐私](PRIVACY.md)

**开发版 0.1.0**。测试使用合成档案、临时密钥和模拟识餐响应。没有请求任何人的真实手表、相册、私人服务或付费接口。没有向商店或微信平台提交版本。

## 已验证的范围

| 检查 | 验证内容 |
| --- | --- |
| 22 项共享引擎测试 | 7/28/90 天窗口、训练与睡眠先后、样本门槛、真实零与缺失、归档脱敏、异常心率、动作修改与还原、餐重换算、冲突合并 |
| 16 项 Swift XCTest | 北京时间跨日、重叠睡眠、锚点删除、健康摘要、凭据边界、来源切换与重新确认、待同步状态跨重启、图片清理与请求隔离 |
| 11 项微信端测试 | WXML 和 WXSS 编译、实际 Page 事件与属性、资源路径、单组纠错、撤销、拍照流程、版本冲突和不同档案切换 |
| 22 项服务测试 | 私人档案隔离和密文存储、单次配对、写入权限、版本、限额、重复提交、跨月、超时、营养映射、删除 |
| 11 项微信云函数与界面测试 | 模拟微信上下文和事务，核对申请码、限额、服务商锁定、重复点击、JPEG 重绘、缺测、加密存储及七日明细 |
| HTTPS 联调 | 本机临时 TLS 证书，Node 运行微信业务代码，Swift 使用实际 Transport 和仅测试用的环回传输层，FastAPI 使用模拟薄荷响应 |
| 独立网关验收 | 通过 Caddy 在环回地址启动独立服务，检查命令行建档、匿名 401、双端配对、上传与读取、撤销、删除 |
| 离线交互 | Chromium 与 WebKit，宽度 320、390、430 和 1300 像素。检查布局溢出、脚本异常、意外网络请求、改重、改单组、还原、日期下钻与费用试算 |
| 工程结构 | 核对 Xcode 引用与 scheme、资源、清单和全部 Swift 语法。两端直接读取同一份已打包的分析代码 |

以上 82 项单元与页面测试之外，联调和浏览器检查单列。Linux 的 Swift 工具链仅能编译和运行通用核心。微信脚本在模拟宿主中执行，离线演示是页面模板的浏览器适配。它们无法验证 Xcode 对 Apple SDK 的实际编译结果、系统权限弹窗、手表写入、正式小程序基础库或真实付费效果。

## 在干净环境复现

从 `mobile` 根目录运行，建议 Python 3.12、Node.js 22 或 24、Swift 6.1。预构建资源随代码交付，日常用 Xcode 或微信开发者工具打开工程无需 npm。

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r tests/requirements.txt
TOOLS="$(mktemp -d)"
npm install --prefix "$TOOLS" --no-save esbuild@0.25.12 miniprogram-compiler@0.2.3 jpeg-js@0.4.4 wx-server-sdk@4.0.2
export NODE_PATH="$TOOLS/node_modules"
export PATH="$NODE_PATH/.bin:$PATH"
bash scripts/check.sh
```

通用检查会对照内置 Xcode 工程和两个 JS 文件是否与生成器一致。若已在本地修改签名、App ID 或 Xcode 自动调整了项目，请在一份未改动的源码副本上执行生成器核对。请勿用生成器直接覆盖手动配置好的签名项目。小程序模板编译测试依赖本机能运行的编译器二进制，本版在 Linux x86_64 验证。开发者工具也要单独检查。

可选网关验收需在 PATH 中有 Caddy 2。本次以 2.11.2 的配置语法核对。仅在本机临时端口运行，测试适配时替换示例域名、服务端口及证书。不会申请真实证书、开外网监听或启用薄荷。

```sh
caddy validate --config service/Caddyfile --adapter caddyfile
python3 tests/gateway.py
```

### 修改或重新生成

| 命令 | 何时运行 |
| --- | --- |
| `python3 scripts/bundle.py` | 修改了 `shared` 后同时更新 `miniprogram/lib/engine.js` 和 `atlas.js` |
| `python3 scripts/xcodeproj.py` | 新增或删除 Swift 源文件时，在独立副本中重建 Xcode 项目和共享 scheme，复查差异 |
| `node scripts/icons.mjs` | 需要重新生成图标和背景时使用，另需 sharp 0.34.5 |
| `node scripts/preview/build.cjs /tmp/Wrist-Demo.html` | 根据当前小程序模板和本机脚本生成无账号演示 |

预览回归和图文指南按下列方式复现。需要 Playwright 对应的浏览器依赖和可用的简体中文字库。最后一条命令会更新 `docs` 内的三张示意图。所有图片都应来自演示数据。

```sh
python -m pip install playwright
python -m playwright install chromium webkit
node scripts/preview/build.cjs "$TOOLS/Wrist-Demo.html"
python tests/preview.py "$TOOLS/Wrist-Demo.html" --browser chromium --shots "$TOOLS/shots"
python tests/preview.py "$TOOLS/Wrist-Demo.html" --browser webkit
python scripts/guide.py "$TOOLS/shots" "$TOOLS/Wrist-Guide.pdf"
```

## 仍需完成的正式设备验收

### iPhone 和 Apple Watch

- [ ] 在 Mac 上选择当前稳定版完整 Xcode，安装 iOS Simulator SDK，运行 `bash scripts/check-apple.sh`。此命令执行核心测试、无签名模拟器编译和 App 包资源核对，输出位于临时目录。完成后再按[安装说明](SETUP.md)配置签名。
- [ ] 检查真机签名含 HealthKit 和 Background Delivery 权限。用 iPhone 进行全选、部分允许、全拒绝、事后撤销、重新授权。未授权数据不得变成真实零或编造分数。
- [ ] 对照「健康」检查前一夜、跨零点睡眠、午睡、手表与其他来源重叠、删除样本、跑步与力量训练。没有逐组数据的活动应能补组，不能凭空出现组数。
- [ ] 在已配对 Apple Watch 完成一条真实活动，核对 iPhone 解锁刷新、后台变化和断网重连。记录系统实际交付时间，不能把请求频率当作服务承诺。
- [ ] 检查相机拒绝、相册取消、HEIC 转向、过大照片、深色模式、动态字体、小屏、VoiceOver、切换后台、钥匙串失效和重新安装。

### 微信与双端

- [ ] 在微信开发者工具以自己的 AppID 导入根目录。合法域名校验保持开启，完成隐私保护指引、类目与接口权限。检查 iOS、Android 微信真机，前后台、分辨率、WebGL 不可用、下拉刷新、拍照和加密存储降级。
- [ ] 在各自的测试档案配对，核对档案号尾号。iPhone 未同意共享时，微信不得看到本地手表数据。开启后核对同一场训练的时间、工作组和同一餐营养总量。
- [ ] 断网改一组再恢复。两个客户端同时改同一餐或一场训练，确保先核对后写入。测试超长冲突列表、换手机、重新配对、撤销、退出、删除、切换至另一档案无串号。
- [ ] 在自有 HTTPS 域名验证服务不会重定向或缓存，代理、日志、崩溃报告不采集请求正文及凭据。验证密钥隔离、数据恢复、撤销、实际留存与备份清除。

### 识餐与上线

- [ ] 在自己的真实微信云开发环境测试名单、云函数超时、数据库事务和同一操作去重。确认调用日志无图片与身份数据。按[识餐方案](VISION.md)验证真实供应商的返回格式和误差。

- [ ] 取得正式接口权益与适用的商用授权，书面核对图片、查询和失败的扣费。先设置很小的上限。只在明确同意后用无身份信息的测试餐图发一次，核对任务号、结果状态、每 100 克口径、膳食纤维单位和控制台扣量。
- [ ] 在本机调整净重并保存、修改餐次，核对未增加供应商提交量。模拟上游超时和缺项用测试替身，避免不必要的真实调用。
- [ ] 完成隐私政策、Apple 隐私清单与商店数据披露、微信隐私声明、相机说明、个人信息保护、第三方处理方与删除流程核查。安装包、发布说明和截图中保留[第三方许可](../NOTICE.md)。
- [ ] 若计划面向公众开放，另行完成账户恢复与身份验证、服务容量、滥用防护、合规和安全审查。当前服务按私人档案和可信管理员设计，不宜直接开放给陌生用户。
