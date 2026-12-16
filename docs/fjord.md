# 极光小屋 · Aurora Cabin

[中文首页](../README.md) · [English](../README.en.md) · [English instructions below](#offline-and-private-use)

从海面看过去，三角形的白色小屋有十一片折板，灵感来自[北极大教堂](https://arkitekturguide.uit.no/items/show/820)。海湾另一侧的[市图书馆](https://arkitekturguide.uit.no/items/show/847)保留了原电影院的双曲薄壳轮廓。弯过海面的[特罗姆瑟大桥](https://arkitekturguide.uit.no/items/show/805)连起两岸。这个小世界缩短了建筑间的距离。人物、动物、船、山、建筑和光效均为程序化建模。

## 先选你要做的事

| 目标 | 做法 | 更新方式 |
| --- | --- | --- |
| 在电脑上试玩 | 解压仓库，打开 `fjord/index.html` | 两份模拟档案，完全离线 |
| 作为网站作品页 | `python fjord.py ../aurora-site --format site` | 生成中英入口、两种预览和可玩的中文展示版 |
| 只分享一个试玩文件 | `python fjord.py ../exhibit.html --exhibit` | 仅模拟档案，关闭私人导入及网址编辑 |
| 给朋友可导入档案的文件 | `python fjord.py ../demo.html` | 发新文件更新，不包含个人记录 |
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

## 点投影台，在小屋里看腕记

直接点小屋中央的心电波图，或按「投影台」。没有 3D 加速时，可以点静态画面里的「打开手表」。如果正在海湾，切回「小屋」或用下方的「健康投影」。

基础小屋可以选人、选日期、看本周曲线。要从同一块屏幕进入腕记完整界面，在仓库根目录运行以下三条命令。需要 Git 和 Python 3.10+。第一步只取公开的腕记前端，脚本会按固定版本校验文件。合成完成后可断网。

```sh
git -c core.autocrlf=false clone --filter=blob:none --no-checkout https://github.com/leoxin99/xinlei-portfolio.git ../wrist-client
git -C ../wrist-client checkout cc7cf4f97f9954d605e3d3982c418407ecf0a0d7 -- wrist
python wrist_cabin.py ../wrist-client/wrist ../Wrist-Cabin.html
```

打开 `Wrist-Cabin.html`，点「投影台 → 在腕记查看趋势与训练」。要看自己的档案，先用「档案 → 导入 JSON」为一个角色打开 Watch Assistant 单人档案。切换角色时请核对来源。两个角色共用一个窗口，不能当作安全隔离的账号。

- 导出的文件只有示例。启动腕记时，页面在内存里传递所选角色的睡眠、日常、活动摘要与覆盖日期，不传姓名、原始设备 ID、路线或完整采样。腕记显示最多 190 个自然日。需要细分训练组时，可在腕记右上角直接打开有动作数据的原档案。
- 日期按起床日查看睡眠，腕记概览中的日常与运动归入前一个完整自然日。进入趋势可按日核对。示例和本人导入的数据彼此独立。投影只显示原来源，腕记内临时修改不会改写投影或手表，需要保留时请在返回前导出加密副本。
- 这个单文件不访问手表，也不自动获取私人服务上的新数据。分享时只给出原始演示文件。引用与许可在腕记的「使用说明」里可查。开发者安装 Playwright 和 Chromium 后可以运行 `python tests/wrist_projection.py ../wrist-client/wrist` 验证三维屏幕、静态屏幕和角色切换。

## 两步放上自己的网站

1. 在项目根目录运行 `python fjord.py ../aurora-site --format site`。只需 Python 3.10+ 标准库。命令会新建一个干净的目录，拒绝使用已有目录、档案和私人名字。
2. 把生成目录中的七个文件一起传到静态主机的 `/aurora/` 下。个人网站链接到 `/aurora/`，英文入口用 `/aurora/?lang=en`。视频和图片要保留同级相对路径。测试时可以直接打开生成的 `index.html`。

想嵌入现有页面，可以在作品详情里加一段 HTML。小屏建议保留独立入口，浏览器全屏或硬件加速不可用时也能打开。

```html
<iframe title="极光小屋 · 互动试玩" src="/aurora/" loading="lazy"
  allow="fullscreen; autoplay" allowfullscreen referrerpolicy="no-referrer"
  style="display:block;width:100%;height:85svh;min-height:580px;border:0"></iframe>
<a href="/aurora/">单独打开极光小屋</a>
```

入口按屏幕方向选择 17.5 秒无声预览。可暂停或点选海湾、手表、书架和伙伴。开启系统「减少动态效果」时，默认暂停。点击进入小屋才加载 `play.html`。只想展示室内可链接到 `/aurora/play.html?scene=cabin&portfolio=1`，看海湾用 `scene=bay`，强制播放入场用 `intro=1`，跳过用 `intro=0`。目标网站需允许本站的内联脚本、样式、内嵌图片及本地 MP4。不要为此降低其他网页的安全策略，可将体验放在独立站点。

**公开文件范围**只有 `index.html`、`play.html`、`icon.png`、`loop-h.mp4`、`loop-v.mp4`、`poster-h.webp` 和 `poster-v.webp`。无需部署后端。只有公开目录能交给作品集，个人版、快照和任何书签导出都不要放进去。

## 操作

初次试玩会乘水上飞机进湾。按空格、Esc 或点「跳过」直接进入，点右上飞机可重播，也能从这里找到市图书馆。私人档案与减少动态效果模式默认直接进屋。

点人物或名牌打开这个人的手表，关闭后点木地板移动。支持 WASD、方向键、拖动、鼠标滚轮和双指缩放。再次点当前场景让镜头回正。点左上角星星获得位置提示。三个星光都收集后，夜空和小屋会有额外光效。音乐默认关闭。

在投影里点指标切换图表，点日期或柱形查看某一天。七天均值仅统计这七个自然日内的有效记录。睡眠对照单独选此前七个有记录的夜晚。步数低于此前七个有效日中位数的 20% 时，会提示检查佩戴或同步。这是数据质量提醒，没有医学诊断用途。活动查询覆盖未知与已确认当天无记录分开显示。器械补录与原始计时分开保留，待核对的器械记录不重复计算。超过三小时的力量训练需在完整看板复核。详情见[异常处理](data-quality.md)。

离线版在现代桌面浏览器中双击即可打开。如果系统用文件预览器显示空白，请保存到磁盘并选择用浏览器打开。若脚本可运行但 WebGL 不可用，仍可从底部按钮查看数据。手机安装入口优先使用 HTTPS 网站，Safari 选分享菜单中的「添加到主屏幕」。游戏不包含多人联机或后台原生手表连接。

## 天光、四季和时间

点右上角时钟，直接选「极夜蓝调」「冬夜极光」「春日破晓」「午夜太阳」「秋日落霞」，或选日期、拖动时间轴。可以暂停、跟随当前奥斯陆时间、用真实 4 小时循环选定的一个本地日，或用 48 秒快速预览。这只改变场景，不改变任何腕表日期及同步安排。

- 坐标 69.6492° N、18.9553° E。`fjord/solar.js` 以 [NOAA 太阳位置算法](https://gml.noaa.gov/grad/solcalc/calcdetails.html)估算方位和高度。日出日落采用太阳中心 −0.833°，民用曙暮光采用 −6°。使用挪威自 1996 年施行的夏令时规则推算至 2099 年。规则若变，远期时间也需修订。
- [午夜太阳](https://www.visittromso.no/midnight-sun)大约在 5 月下旬至 7 月下旬出现。[冬季极夜](https://www.visittromso.no/winter)约从 11 月下旬到次年 1 月中旬。冬至中午仍有蓝色暮光。山脊、折射和云层会改变肉眼能否看到太阳。
- 以 [2026 年当地天文表](https://www.timeanddate.com/sun/norway/tromso?month=12&year=2026)为复核参考，冬至全天无日出，夏至全天无日落。选 3 月 20 日试试日出和日落。积雪、月相和[极光](https://www.tgo.uit.no/articl/nord_eng.html)由美术规则模拟，不能用作天气或极光预报。

## 把项目和服务放进小屋

点四本书的书脊或底部「书架」。可分别填写文字识别、项目主页或 Notion、长期记忆库、云桌面的 HTTPS 地址，点「应用」，核对域名后再打开。点狐狸或雪鸮可分别打开 ChatGPT 或 Gemini 的网页，也可以换成其他服务。外部网站在新标签页打开，登录、算力和应用均由对应服务提供。这里没有远程桌面串流、自动读取笔记或调用 AI 模型的功能。

链接存在当前窗口，重新加载后重置。要保留时用「导出书签」，下次「导入书签」。`fjord-links.json` 是独立的明文文件，只装六个网址。不要填写密钥、免登录分享地址或包含令牌的链接。打开链接时不附带健康记录或来源页地址。静态试玩版只说明用途，不会启动外部应用。

### 增加下一个目的地

当前只有特罗姆瑟可以游玩。新地点可以由独立页面实现。在完整版的 `fjord/index.html` 中，终端和场景脚本加载后注册可信的本地入口。下面的示例需要你自己提供 `new-york/index.html`。

```js
window.AuroraCabin.registerLocation({
  id: "new-york",
  label: "纽约",
  detail: "哈德孙河边的下一站",
  enter: () => location.assign("./new-york/index.html")
})
```

`id` 使用 1 至 48 个小写字母、数字或连字符。重复或非法标识返回 `false`。用户在飞机菜单中点「出发」才执行 `enter`，不传入手表数据。新模块与页面共享脚本权限，只加载自己信任的代码。离开页面会清除尚未导出的书签和临时导入。

## 数据边界

- 单机游戏直接从本地读取资源，作品集网站从本站加载静态文件。导入功能只接受 Watch Assistant 归档及精简摘要，最大 64 MiB。原始 Apple ZIP、佳明 FIT 请先用主项目整理。不要导入 `config.json`。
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

Use the private HTTPS service at `/fjord` for an up-to-date view. The server serves one person's summary and protects both the game and `/fjord.json` with the dashboard credentials. Returning to the foreground or opening the projection reads the stored summary without initiating another Garmin sync. Both the local archive and the server use the main project's data schema. The optional Page embed uses an integrity-pinned copy of Three.js from jsDelivr and falls back to pre-rendered views if it is unavailable. Use the exhibition build for public hosting.

The seven-day chart averages available measurements in each calendar window. Sleep comparisons use seven earlier recorded nights. A step count below 20% of the previous seven recorded days' median is a reminder to check watch wear and sync coverage. This heuristic is not a medical assessment.


### The optional Wrist dashboard

Tap the projector in the middle of the room, or use the watch button on the still image if WebGL is unavailable. The normal game shows a week at a time. To add the full dashboard, run the three commands under [the Wrist build instructions](#点投影台在小屋里看腕记) above. They pin the MIT-licensed client to a reviewed revision. No server or API key is required. Open `Wrist-Cabin.html` and select the projector, then **在腕记查看趋势与训练**.

Only the selected character's summary passes into the dashboard in memory. Open the original single-person Watch Assistant archive directly in the dashboard if you need its individual sets. The overview uses the selected wake date for sleep and the previous complete day for activity. Closing the dashboard drops temporary changes. Export an encrypted copy first to keep them. Both local slots share a screen and do not provide account isolation. The build only includes synthetic examples.

### Share the public build

Run `python fjord.py ../aurora-site --format site` and copy the seven files together to an empty static directory such as `/aurora/`. Open `/aurora/?lang=en` for the English introduction. The Chinese game loads after a visitor chooses Play. Use `python fjord.py ../exhibit.html --exhibit` for a single exhibition file. Both formats reject personal data and custom names. Keep all snapshots and bookmark exports private.

The first demo visit includes an optional seaplane arrival. Skip it with Esc or Space. The plane menu replays the flight or visits the library. Link directly to `play.html?scene=bay` for the fjord, `?scene=cabin` for the interior, or `?intro=1` to replay the flight. The initial scene honours reduced motion.

### Time and destinations

The clock uses Tromsø coordinates and Oslo summer time. Follow local time or loop one selected day in four hours or 48 seconds. This changes the scene only. The [NOAA model](https://gml.noaa.gov/grad/solcalc/calcdetails.html) estimates solar altitude and azimuth. Terrain and weather affect visibility. Snow, moonlight and the aurora are artistic effects. The cabin borrows the eleven white fins of the Arctic Cathedral. A separate building represents the library's saddle roof.

In the full game, set HTTPS links for four books and two flying companions. Check the destination before opening. Third-party services handle their own login and processing. No health data is attached to the link. To preserve shortcuts between sessions, export and reimport `fjord-links.json`. It contains plaintext URLs. Avoid tokens and sign-in links.

Use `window.AuroraCabin.registerLocation({id, label, detail, enter})` from trusted local scripts, as in the [example above](#增加下一个目的地). The plane menu calls `enter()` on selection without a health payload. Other destinations need their own implementation. Only Tromsø ships with the game.

### Offline checks

```sh
python -m unittest discover -q
node --test tests/fjord-solar.test.cjs
```

Node 18+ is only needed for the solar tests. The tests cover equinox and solstice events, clock changes, time compression, offline packaging, exhibition isolation and authenticated routes.
