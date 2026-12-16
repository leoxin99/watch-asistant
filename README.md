[**简体中文**](README.md)　/　[English](README.en.md)　 · 　[MIT](LICENSE)

# Watch Assistant

[**在手机上打开腕记**](https://xinlei99.com/wrist/)　·　[微信小程序](mobile/docs/CLOUDBASE.md)　·　[iPhone 与 Apple Watch](mobile/README.md)　·　[识餐选项与费用](mobile/docs/VISION.md)

网页版默认使用合成记录。在右上角「示例数据」打开自己的单人归档，数据只留在当前页面。点「趋势 → 近 7 日记录核对」可区分漏记和已核实的空活动日。Safari 分享菜单可以把腕记添加到主屏幕。

![腕记的今天、训练与趋势页面，数据均为合成示例](mobile/docs/Overview.png)

在手机上看这一周睡得怎样、练了多少，以及哪些变化值得回看。每个实例归一个人使用，接入 **Garmin 中国站** 或 **Apple 健康**。看板和统计在自己的服务器上运行。

<img src="docs/dashboard.png" alt="合成数据演示，左侧为七日记录，右侧为睡眠、静息心率与关联分析" width="100%">

## 极光小屋 · 从一块手表开始的个人终端

[下载项目 ZIP](https://github.com/leoxin99/watch-asistant/archive/refs/heads/main.zip) → 解压，双击 **`fjord/index.html`**。坐水上飞机飞进挪威特罗姆瑟的海湾，点一下手表，七天的记录就浮在小屋里。无需安装、登录或填写手表密钥，两位旅客用的是模拟数据。

<img src="docs/projection.webp" width="100%" alt="点开手表后，投影显示模拟的睡眠、步数、静息心率与七天趋势">

<p><img src="fjord/harbor.webp" width="49%" alt="极光下的北极大教堂风格小屋、码头和海湾"> <img src="fjord/cabin.webp" width="49%" alt="小屋里的旅客、橘猫、投影台和项目书架"></p>

- **看一周的变化。** 点角色或投影台，选指标和日期。点地板走动，拖动旋转，双指缩放。没开 WebGL 也能用静态场景查看记录。
- **拨动季节。** 点右上角时间，在极夜、日出、午夜太阳和日落之间切换。可跟随当地时间，或在 4 小时、48 秒里过完选定的一天。
- **摆放常用工具。** 打开书架，把笔记、知识库和云桌面的 HTTPS 链接放进书里。小狐狸和雪鸮可以打开 AI 服务。地址默认只留在当前页面，健康记录不会随点击传给这些服务。
- **看自己的手表。** 在「档案」里临时导入项目生成的 `archive.json`。两个角色共享屏幕，无权限隔离。想在手机上自动更新，按下文部署，把受保护的 `/fjord` 加到主屏幕。只有第一位角色跟随服务更新，游戏刷新仅读已存摘要。

### 把小屋放进作品集

在仓库根目录执行一次。将生成的 **`aurora-site/`** 目录上传到静态网站，保留目录结构。中英文入口按屏幕选取横竖短片，点击「进入小屋」才加载中文游戏。公开试玩版仅含模拟数据，关闭个人导入和自定义网址。

```sh
python fjord.py ../aurora-site --format site
```

只分享一个文件可用 `python fjord.py ../exhibit.html --exhibit`。带档案的私人快照请留在自己的设备。

[导入、分享、光照算法与新地点接口](docs/fjord.md) · [服务器怎么选，怎样用 Cloudflare 域名](docs/hosting.zh.md)

## 两步在手机上使用

需要一台持续在线、安装 Docker 和 Compose v2 的 Linux 主机。先让自己的域名指向它，开放 TCP 80 和 443 供 HTTPS 使用。把下方域名换成你自己的。只想本机试用可跳到[本地运行](#本地运行)。

**1. 在服务器的私人终端初始化。** 佳明用户准备好[中国站个人 API 密钥](https://developer.garmin.com/gc-developer-program/personal/personal-api/)，按隐藏提示输入。Apple 用户把最后一行的 `garmin` 换为 `apple`。

```sh
git clone https://github.com/leoxin99/watch-asistant.git
cd watch-asistant
sh deploy.sh garmin watch.example.com
```

**2. 在手机上打开脚本显示的 HTTPS 地址。** 用户名为 `watch`，密码由脚本生成，保存在自己的密码管理器中。在 Safari 分享菜单或安卓浏览器菜单中选择「添加到主屏幕」。首次签发证书可能需要几分钟。佳明在北京时间中午取数；首次启动若已过中午就执行当天同步。Apple 用户还需完成下面的一次性授权。

### Apple Watch 如何自动更新

Apple Watch 先与 iPhone 上的健康 App 同步。iOS 要求你在手机上授权访问健康数据。自动发送采用第三方 [Health Auto Export](https://help.healthyapps.dev/en/health-auto-export/automations)，部分功能可能需要付费。

1. 授权所需的睡眠、步数、心率、静息心率及训练。在 Automations 中选择 REST API，使用 POST 和 JSON。地址填 `https://watch.example.com/apple`，请求头 `Authorization` 填 `Bearer 你的上传令牌`。令牌由部署脚本生成，和看板密码分开保存。
2. 健康指标选择按天汇总、开启 Summarize Data；训练选择 Workouts v2。需要分开导出时建立两条相同地址的规则。建议覆盖近 7 天，先手动运行一次，确认 HTTP 200 和看板日期。后台时机受 iOS、电量、锁屏及设备同步影响。[格式说明](https://help.healthyapps.dev/en/health-auto-export/export-format)

同一设备重复发送时按日期或训练 ID 合并。手动 ZIP 与自动 JSON 的训练标识不同，请选用一种方式或分开存储。苹果原生 ZIP 适合一次性体验。

## 手机上能看到什么

<img align="right" src="docs/mobile.png" alt="手机周报示意，使用合成数据" width="230">

- 点选七日记录或 28 天睡眠柱，查看当晚详情。箭头按周切换，日历可以直接定位。
- 用前 28 天的个人基线检查近期静息心率。连续三天超过提示线时，显示数值和复查建议。
- 近 42 天内有至少 21 对有效记录时，显示睡眠时长和起床日静息心率的秩相关及样本数。关联只用于提出可复查的问题。
- 逐项查看跑步分段和力量工作组。佳明详情受设备和 API 能力影响。忘记关表时，保留原值，并显示长尾估算或待核对状态。

界面当前使用中文。两张截图均为合成数据。[方法与文献](docs/analysis-methods.md) · [异常修正规则](docs/data-quality.md)

<br clear="right">

## 更新时间和数据存放

| 环节 | 实际行为 |
| --- | --- |
| 佳明 | 手表先同步至 Garmin Connect。常驻服务每天北京时间 12:00 运行一次，回看 7 个完整日和今晨睡眠，补查停机日期和未解决缺口。当天已启动的轮次不重复抓取。 |
| Apple | iPhone 发送后写入归档。支持每日汇总睡眠、步数、心率范围、静息心率和 v2 训练。空白日期保持未知。 |
| 手机周报 | 页面可见时每 60 秒检查一次服务器归档版本，回到前台也会检查。归档变化后自动重载。 |
| 隐私 | 数据和配置在 Docker 命名卷 `watch-data` 的 `/data`，采用文件权限保护。HTTPS 加密传输，磁盘与备份加密由主机提供。主机管理员可读取文件。查看者可访问完整历史及可能含位置的运动详情。 |

每台部署只选一个来源，避免两块表或同步到 Apple 健康的佳明副本重复计数。GitHub 存放代码、文档与合成截图。运行无须 OpenAI 密钥、邮件转发或 GitHub Actions。请勿把私人归档、配置或生成的 HTML 上传到公开仓库。若使用 Codex 私人 Page，也会在所选账户的私人空间存储摘要。

## 本地运行

建议使用 Python 3.12。先安装依赖，然后只执行一组数据源命令。默认数据目录为 `~/.watch-assistant`，可用 `WATCH_DIR` 指定仓库外的独立目录。

```sh
python -m pip install -r requirements.txt
# Garmin 中国站
python watch.py garmin
python watch.py sync
python watch.py serve
```

或在 iPhone「健康 → 头像 → 导出所有健康数据」保存 ZIP，再运行以下命令。

```sh
python watch.py apple
python watch.py import /path/to/export.zip
python watch.py serve
```

本机打开 `http://127.0.0.1:8787`，账号 `watch`，密码见私有目录的 `config.json` 中的 `password`。ZIP 导入只选来源或设备信息包含 Watch 的样本，晚 18 点起的分期归次日，重叠区间去重。午睡、轮班和多设备记录请复核。所有统计日期以北京时间为主，佳明活动保留设备当地开始时间。本机服务在电脑关机期间暂停。

## 维护

- 检查状态用 `docker compose ps` 和 `docker compose logs --tail 30 watch`。出现部分待补时，可在服务器上查看 `/data/archive.json` 的 `sync.pending`。失败的日期进入下轮。主机中午停机，到次日中午补查。
- 更新前备份卷，执行 `git pull --ff-only` 和 `docker compose up -d --build`。普通重启用 `docker compose restart`。现有配置会保留。删除卷会清空其中的数据和凭据。
- 原有离线脚本、FIT 参数、Windows 使用方式和 Gmail 迁移见[本地指南](docs/local-guide.zh.md)。
