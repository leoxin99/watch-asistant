# Watch Asistant

Watch Asistant 在你的电脑上直接读取佳明中国站的睡眠、日常和运动数据，合并成个人 JSON 归档，再生成可离线打开的 HTML 看板。看板可以回顾睡眠窗口、个人日常基线、训练时长与心率，以及训练结束至入睡的间隔。

运行流程是 **Garmin API → 本地取数 → 本地归档 → 本地看板**。GitHub 提供源代码的下载和更新。已经下载源码后，运行时只需访问佳明 API。

## 1. 下载源码

需要 **Python 3.9 或更新版本**、能访问 `personal.connectapi.garmin.cn` 的网络，以及你自己的 Garmin 中国站个人 API 密钥。脚本仅使用 Python 标准库。

可以在 GitHub 上选择 **Code → Download ZIP**，解压后在终端进入项目目录。装了 Git 也可以克隆。

```sh
git clone https://github.com/leoxin99/watch-asistant.git
cd watch-asistant
python --version
```

如果系统中的命令是 `python3` 或 `py -3`，可替换下文的 `python`。个人 API 用于读取本人的数据。每位使用者都需要自己的佳明账号、密钥和本地归档。[Garmin 个人 API](https://developer.garmin.com/gc-developer-program/personal/personal-api/) · [用途及访问范围](https://developer.garmin.com/gc-developer-program/personal/personal-faq/)

## 2. 在仓库外准备密钥和数据目录

下方用家目录下的 `watch-assistant-private` 举例。使用有账户访问保护、未配置自动同步到网盘的目录，以便密钥、JSON 和生成的 HTML 都留在这台电脑上。

macOS / Linux：

```sh
umask 077
private_dir="$HOME/watch-assistant-private"
mkdir -p "$private_dir"
```

Windows PowerShell：

```powershell
$privateDir = Join-Path $HOME "watch-assistant-private"
New-Item -ItemType Directory -Path $privateDir -Force | Out-Null
```

在该目录下用文本编辑器创建 `garmin-key.txt`，只保存你自己的密钥一行。也可以由系统凭据管理器向运行进程提供 `GARMIN_PERSONAL_API_KEY`，此时省略 `--key-file`。将 Windows 目录的访问权限限制在自己的账户内。

## 3. 读取一组已有记录的日期

下面的日期是示例。把 `--sleep` 的值换成你有睡眠记录的**起床日**，把 `--daily` 和 `--activities` 的值换成已有记录的完整自然日。每个选项都可以给多个日期，时区为北京时间。

macOS / Linux：

```sh
python garmin_sync.py --key-file "$private_dir/garmin-key.txt" --sleep 2026-01-11 --daily 2026-01-10 --activities 2026-01-10 > "$private_dir/incoming.json"
```

Windows PowerShell：

```powershell
$keyFile = Join-Path $privateDir "garmin-key.txt"
$incoming = Join-Path $privateDir "incoming.json"
python garmin_sync.py --key-file "$keyFile" --sleep 2026-01-11 --daily 2026-01-10 --activities 2026-01-10 | Out-File -Encoding utf8 "$incoming"
```

若提示认证失败，检查密钥的所属站点，以及这台电脑能否访问佳明中国站。若已输出有效的 `incoming.json`，其中 `records` 是按类型和日期归类的数据，`errors` 列出请求失败的区间。成功读完的日期可以先归档，失败日期可以之后补查。对于睡眠和日常，返回空列表时可在同步完成后复查。训练请求成功但当天为空时，也可能当天没有训练。

## 4. 更新归档并生成看板

macOS / Linux：

```sh
python update_archive.py "$private_dir/incoming.json" "$private_dir/archive.json"
python render_report.py "$private_dir/archive.json" "$private_dir/report.html"
```

Windows PowerShell：

```powershell
$archive = Join-Path $privateDir "archive.json"
$report = Join-Path $privateDir "report.html"
python update_archive.py "$incoming" "$archive"
python render_report.py "$archive" "$report"
```

用浏览器打开 `report.html`，在「睡眠」「日常」「训练」之间切换。归档还没有有效记录时，先在 Garmin Connect 确认已同步，然后换一个已有记录的日期重试。生成后的 HTML 内嵌个人记录，请与归档存放在同一个私有目录。

以后重复第 3、4 步即可更新同一份归档。睡眠和日常按日期合并，训练按活动 ID 合并，后一次请求缺少的字段会保留已有值。需要回补时，把遗漏日期加到对应选项里。旧报告可读入已有的可选 `setSessions` 逐组数据。七日界面通过 FIT 读取工作组、分段和采样。

### 七日回顾小组件

直接用浏览器打开源码中的 `weekly.html`，点击「导入本地归档」选择 `archive.json`。页面离线读取文件。也可以把归档嵌入单个 HTML，方便在自己的设备上打开。

```sh
python render_report.py --weekly "$private_dir/archive.json" "$private_dir/weekly.html"
```

默认回顾打开页面时北京时间昨天及之前的七个完整自然日，今晨的睡眠单独展示。用日期选择器或左右箭头查看更早的七天。定时生成固定日期的快照时，在命令中增加 `--as-of YYYY-MM-DD`，指定北京起床日。例如取值 `2026-01-11` 时，回顾 1 月 4 日至 10 日，另列 1 月 11 日的睡眠。

小组件复用归档的 `sleep`、`daily`、`activities` 数组。均值只纳入有数值的日期，并显示有效天数。训练按本地开始时间逐项展示，时长默认采用 `duration_sec`，核实的长尾异常按详情中的依据修正。缺项显示「—」，已记录的零值显示为 0。`update_archive.py` 会把成功查询、且有活动或有效日常指标佐证的日期写入可选的 `coverage.activities` 字符串数组。当天无活动且已核对时显示「0 次」；旧归档的空白日期显示「未核对」。整周均无训练时，只有七天全部核对完才显示周合计 0。跑步距离和时长齐全时，页面还会计算每公里配速。在自己的页面中可直接用 iframe 嵌入生成的周报，内嵌归档的 HTML 含个人记录，适合存放在私有目录。

### 同步完整明细

在原同步命令上加 `--details`，即可保留佳明睡眠摘要、活动详情和运动采样。要从原始文件读取力量工作组、跑步分段和其他 FIT 消息，先运行 `python -m pip install garmin-fit-sdk`，并使用 `--details --fit`。更新归档后，用 `render_report.py --weekly` 重新生成看板。点进睡眠或活动后可展开原始数据。原始 FIT 解码和轨迹可能让导出的文件达到数十 MB，请存放在私人目录。

- [数据异常与修正](docs/data-quality.md)
- [睡眠、力量与跑步分析方法](docs/analysis-methods.md)

## 5. 自动运行与二次开发

- **在自己电脑上跑**。用 macOS 的 launchd、Linux 的 cron 或 Windows 的任务计划程序每天触发一次，将上述三步放进本机脚本。给脚本传入当天起床日和昨天的完整自然日，保留取数失败和仍待设备同步的日期供下次补查。本文的三个命令是手动可复用流程，调度和待补日期可由你的本机脚本管理。设置任务工作目录为项目目录，并使用 Python、仓库外数据目录的绝对路径。准点运行取决于设备是否在线以及系统的休眠设置。
- **在 Codex Cloud 改代码**。仓库可作为代码检出的来源。Cloud 默认环境是否能无仓库启动取决于入口和工作区是否提供该选项。云机会有独立的文件系统，无法自动读取你电脑上的密钥和数据。若要让云端实际取数，须在云端单独提供私密凭据，并接受个人记录由云端任务处理。数据只留本机时，用匿名测试数据验证云端代码即可。[Codex 云环境](https://learn.chatgpt.com/docs/environments/cloud-environments)
- **把框架复用到自己的项目**。可 Fork 或下载代码。把新的数据来源接到归档格式上即可复用看板。顶层保留 `sleep`、`daily`、`activities` 三个数组，睡眠和日常用 `date`，训练用 `id` 和 `start_local`。日期用 `YYYY-MM-DD`，本地时间用 `YYYY-MM-DD HH:MM:SS`。睡眠时长字段以分钟记录，训练时长以秒记录。字段转换在 `update_archive.py`，页面在 `report.html`，两者可按需扩展。公开仓库只提交源码和合成测试样本。

## 从 Gmail 中转迁移

1. 先在本机直连取数并生成至少一份报告，核对 Garmin Connect 里同一天的睡眠、日常和训练。
2. 在旧的日报工具中暂停读取 Gmail 的自动化，避免重复生成日报。
3. 使用创建旧触发器的 Google 账号进入 [Apps Script 触发器](https://script.google.com/home/triggers)，删除旧同步项目里定时读取 Garmin 并发邮件的触发器。回到项目的「执行记录」，核对后续发信是否已停止。
4. 确认旧脚本无其他用途后，在 Apps Script 项目设置的脚本属性里清理该项目保存的旧凭据和收件配置。Gmail 连接仍被其他任务使用时可以保留。历史邮件可以按自己的归档需要处理。

[Google Apps Script 可安装触发器说明](https://developers.google.com/apps-script/guides/triggers/installable)
