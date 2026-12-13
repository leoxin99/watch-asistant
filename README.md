[**简体中文**](README.md)　/　[English](README.en.md)　 · 　[MIT](LICENSE)

# Watch Assistant

在手机上看这一周睡得怎样、练了多少，以及哪些变化值得回看。每个实例归一个人使用，接入 **Garmin 中国站** 或 **Apple 健康**。看板和统计在自己的服务器上运行。

<img src="docs/dashboard.png" alt="合成数据演示，左侧为七日记录，右侧为睡眠、静息心率与关联分析" width="100%">

## 先去极光小屋玩一会儿

[下载整个项目 ZIP](https://github.com/leoxin99/watch-asistant/archive/refs/heads/main.zip) → 解压 → 双击 **`fjord/index.html`**。浏览器支持 WebGL 就能看到小屋。无需服务器、账号或手表密钥。展示的是两位虚构访客的模拟记录。

<p><img src="fjord/cabin.webp" width="49%" alt="小屋里有两个戴手表的角色、发光投影台和橘猫"> <img src="fjord/harbor.webp" width="49%" alt="极光下的白色折板建筑、码头、冰湾和小船"></p>

- 点人物、手表或中央投影台，切换日期和七日趋势。地板可以点选走动，拖动旋转、双指缩放。小猫和海湾里还有三颗星星等你找。
- 想看自己的数据，点「档案」给一位角色导入项目生成的 `archive.json`。选第二份文件能在同一台设备展示另一人的记录。这里只是两个展示位，不能隔离权限。临时导入和改名会在重新加载时重置。
- 想让手机每天看到新数据，部署下方服务并把 `https://你的域名/fjord` 添加到主屏幕。沿用看板的访问保护。打开投影、点刷新或回到前台时只读取已保存的摘要。每台服务只自动更新第一个角色。全量 FIT 和明细仍在原看板。
- 想发给朋友，在项目根目录执行 `python fjord.py ../Tromso.html` 生成一个独立演示文件。需要放到静态托管时，将文件命名为 `index.html`。不要把带有个人数据的版本上传。

[如何生成私人快照和精简 JSON](docs/fjord.md) · [服务器怎么选，怎样用 Cloudflare 域名](docs/hosting.zh.md)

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
