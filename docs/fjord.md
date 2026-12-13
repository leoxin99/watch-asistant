# 极光小屋 · Aurora Cabin

[中文首页](../README.md) · [English](../README.en.md) · [English instructions below](#offline-and-private-use)

原创建模取意于挪威特罗姆瑟的[北极大教堂](https://www.visittromso.no/arctic-cathedral)。白色折板和玻璃山墙外是海湾，室内改想成一间温暖的小书屋。角色、家具、山体、船和极光都由本地代码生成，未使用第三方游戏资产。

## 先选你要做的事

| 目标 | 做法 | 更新方式 |
| --- | --- | --- |
| 在电脑上试玩 | 解压仓库，打开 `fjord/index.html` | 两份模拟档案，完全离线 |
| 给朋友一个文件 | `python fjord.py ../demo.html` | 发新文件更新，不包含个人记录 |
| 上手自己的档案 | 打开「档案」，在对应人的名字下选择「导入 JSON」 | 只在本次窗口内生效，可撤销 |
| 本地长期保留一份快照 | 使用下方 `--archive` 命令 | 来源更新后，用新文件名重新生成 |
| 手机随时看 | 部署私人服务，收藏 `/fjord` | 服务负责取数，游戏仅刷新已存数据 |

保存为单个文件只需要 Python 3.10 或更高版本。以仓库根目录为工作目录。更换示例文件路径，输出应为尚不存在的新文件。生成带档案或私人名字的文件时，目标必须在仓库外。

```sh
# 取出精简摘要，可直接导入角色。原始归档仍留在私有目录。
python fjord.py ../my-watch.json --format summary --archive ~/.watch-assistant/archive.json

# 生成一个人的离线版，另一位角色留空。
python fjord.py ../my-cabin.html --archive ../my-watch.json

# 双人共享一台可信设备时才使用两份档案。请先征得对方同意。
python fjord.py ../our-cabin.html --archive ../one.json --archive ../two.json --names 甲 乙 小猫
```

在 Windows PowerShell 里可用 `"$HOME/.watch-assistant/archive.json"` 作为归档路径。程序保留最近 120 个有记录的日期，省略设备 ID、原始采样、GPS、个人备注和配置。**输出的私人 HTML 和 JSON 都可以直接读出内容，未进行文件加密。** 请妥善保管，勿上传到公开静态站或仓库。转发演示版时，直接发最初生成的纯演示文件。

## 操作

点人物或名牌打开这个人的手表，关闭后点木地板移动。支持 WASD、方向键、拖动、鼠标滚轮和双指缩放。再次点当前场景让镜头回正。点左上角星星获得位置提示。三个星光都收集后，夜空和小屋会有额外光效。音乐默认关闭。

在投影里点指标切换图表，点日期或柱形查看某一天。七天均值仅统计这七个自然日内的有效记录。睡眠对照单独选此前七个有记录的夜晚。步数低于此前七个有效日中位数的 20% 时，会提示检查佩戴或同步。这是数据质量提醒，没有医学诊断用途。活动查询覆盖未知与已确认当天无记录分开显示。器械补录与原始计时分开保留，待核对的器械记录不重复计算。超过三小时的力量训练需在完整看板复核。详情见[异常处理](data-quality.md)。

离线版在现代桌面浏览器中双击即可打开。如果系统用文件预览器显示空白，请保存到磁盘并选择用浏览器打开。若脚本可运行但 WebGL 不可用，仍可从底部按钮查看数据。手机安装入口优先使用 HTTPS 网站，Safari 选分享菜单中的「添加到主屏幕」。游戏不包含多人联机或后台原生手表连接。

## 数据边界

- 单机游戏和普通静态站无需联网读取资源。导入功能只接受 Watch Assistant 归档及精简摘要，最大 64 MiB。原始 Apple ZIP、佳明 FIT 请先用主项目整理。不要导入 `config.json`。
- `/fjord` 和 `/fjord.json` 沿用原有访问控制，响应设置为私有且不缓存。网页从后台回到前台、打开手表或点刷新会查看服务器上已有摘要。仅第一个角色绑定服务，第二个角色可临时使用自己导入的文件。
- 可选的 `--format page` 输出供私人 Page 的精简嵌入使用。它载入固定版本的 Three.js 并检查文件完整性，加载失败时显示本地预渲染图与日期选择。该模式只展示传入摘要，不上传手表数据。把它嵌入 Page 等于把摘要存入该 Page 所属的云空间。仅在明确需要时将其放到自己控制的私人 Page。三维渲染取决于宿主的 WebGL 支持。
- `fjord/vendor/three.min.js` 来自 [three 0.160.1](https://www.npmjs.com/package/three/v/0.160.1)，保留 [MIT 许可](../fjord/vendor/THREE-LICENSE.txt)。项目代码为 [MIT](../LICENSE)。

## Offline and private use

Extract the repository, open `fjord/index.html` and tap a traveller or the projection console. Tap the floor or use WASD to walk. Drag to orbit, use a wheel or pinch to zoom, and press the selected location again to recenter. Three collectible stars unlock extra light effects. Music is opt-in.

Run these commands from the project root with Python 3.10 or newer. No extra Python dependencies are needed for packaging. Choose new filenames outside the repository.

```sh
python fjord.py ../demo.html
python fjord.py ../summary.json --format summary --archive ~/.watch-assistant/archive.json
python fjord.py ../private.html --archive ../summary.json
python fjord.py ../household.html --archive ../one.json --archive ../two.json --names Sam Jo Kit
```

The first command builds a shareable, self-contained demo. The remaining outputs contain readable, unencrypted health information. A snapshot keeps up to 120 recorded days and excludes raw tracks, device IDs, notes, samples and credentials. Use a shared two-person file only with mutual consent. Neither traveller provides an access boundary. In-memory imports made through 档案 (records) are limited to 64 MiB per JSON file and reset on reload.

Use the private HTTPS service at `/fjord` for an up-to-date view. The server serves one person's summary and protects both the game and `/fjord.json` with the dashboard credentials. Returning to the foreground or opening the projection reads the stored summary without initiating another Garmin sync. Both the local archive and the server use the main project's data schema. The optional Page embed uses an integrity-pinned copy of Three.js from jsDelivr and falls back to pre-rendered views if it is unavailable. Only publish the standalone demo to a static host.

The seven-day chart averages available measurements in each calendar window. Sleep comparisons use seven earlier recorded nights. A step count below 20% of the previous seven recorded days' median is a reminder to check watch wear and sync coverage. This heuristic is not a medical assessment.
