"""Rebuild the illustrated guide from synthetic screenshots produced by tests/preview.py."""

from argparse import ArgumentParser
from pathlib import Path
from html import escape
import base64

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ICON = ROOT / "ios/Wrist/Assets.xcassets/AppIcon.appiconset/Icon.png"

BOARDS = [
    (
        "Overview",
        "每天打开这三个页面",
        [
            ("today", "今天", "与前 7 个有效夜晚对照"),
            ("workouts", "训练", "每个肌群都能追溯到动作"),
            ("trends", "趋势", "查看样本数与变化幅度"),
        ],
    ),
    (
        "Meal",
        "拍照后，只需确认这一餐",
        [
            ("photo", "拍一人份", "体验版会使用示例餐图"),
            ("meal", "核对餐次", "先看估算和实际识别内容"),
            ("weighed", "净重可选", "本机换算，无需再发送照片"),
        ],
    ),
    (
        "Training",
        "改一组，保留其余记录",
        [
            ("lift", "点进训练", "查看手表提供的原始摘要"),
            ("one", "只改第 2 组", "选上斜杠铃卧推，改为 40.5 kg"),
            ("changed", "核对结果", "总组数不变，可恢复原值"),
        ],
    ),
]

GUIDE = [
    (
        "先在手机上试一遍",
        "today",
        "今天",
        [
            (
                "不接手表也能试",
                "想看网页版就打开 xinlei99.com/wrist/。本指南展示小程序页面，可用浏览器打开随附的 Wrist-Demo.html 离线试用。",
            ),
            (
                "试三个入口",
                "点睡眠卡片看前 7 晚。点拍照记餐试算一份午餐。切到训练或趋势，查看动作和对应日期。",
            ),
            (
                "准备接入自己的数据",
                "完整解压工程包。iPhone 工程、小程序和服务端在同一个 mobile 目录，请保留目录结构。",
            ),
        ],
        "离线文件使用固定的虚构记录，重新加载就还原。它不会访问相机、账号、手表或网络。",
    ),
    (
        "把手表接到 iPhone",
        "sleep",
        "睡眠与基线",
        [
            (
                "先由开发者安装",
                "在 Mac 上打开 ios 目录里的 Wrist.xcodeproj。选签名团队和唯一包名，确认 HealthKit 与后台交付能力，用 Xcode 运行到 iPhone。",
            ),
            (
                "用户只需授权",
                "先确认 iPhone 健康 App 已有手表记录。进入腕记右上角的手表图标，点「连接 Apple 健康」，按需允许读取。",
            ),
            (
                "看哪一天的数据",
                "今天看起床夜，步数和运动汇总看昨天。缺项会留空。示例中的睡眠评分仅在来源提供时展示。",
            ),
        ],
        "Apple Watch 先同步给 iPhone。后台通知由系统安排。手机锁定、授权不全或晚同步时，解锁并下拉刷新。",
    ),
    (
        "拍照记餐，净重选填",
        "weighed",
        "改为 500 克后",
        [
            (
                "拍一人份",
                "在今天点「拍照记餐」。真实识餐需启用微信云函数或配对个人服务。避开人脸和证件，预览后按次同意发送。",
            ),
            (
                "先核对，再保存",
                "选择早餐、午餐、晚餐或加餐，核对食物名和估算。若明显认错，可放弃或重拍，重拍可能另计费。",
            ),
            (
                "称了重量再改",
                "扣掉餐具和剩余食物。示例鸡腿饭从 450 克调为 500 克，热量从 620 变为约 689 千卡，按原比例本机计算。",
            ),
        ],
        "照片只能估算食材、油量和比例。未知营养值显示为横线。模型只接收餐图和识别指令，不会收到手表摘要。",
    ),
    (
        "只改卧推的第 2 组",
        "one",
        "按组修正",
        [
            ("找到工作组", "点训练列表的第一场力量训练，再点「平板杠铃卧推」。示例有 4 组，每组 8 次。"),
            ("改动作和重量", "在胸部选上斜杠铃卧推，修改范围选「只改第 2 组」，将重量改成 40.5 公斤。"),
            (
                "核对原始值",
                "保存后拆为 1、1、2 组，整场仍是 10 组。可查看原始工作组或恢复手表记录，修改只作用于腕记。",
            ),
        ],
        "Apple 健康常只提供整场训练摘要。没有逐组明细时可补记动作。肌群图用来查练了哪里，无法判断损伤或恢复程度。",
    ),
    (
        "看趋势前，先看样本",
        "trends",
        "7 天趋势",
        [
            (
                "先选指标与周期",
                "选择睡眠、步数、静息心率或运动。点柱子看当天，点有效天数看完整列表。两个时段覆盖各达 70% 才比较。",
            ),
            (
                "核对训练先后",
                "以当日最后一场力量训练结束时间分组，仅纳入之后实际开始、次日起床的睡眠。点「核对样本与方法」查看对应日期。",
            ),
            (
                "留意个人差异",
                "20 点是观察分界。两组各满 5 晚才比较。示例里的 18 分钟只说明这两组记录不同，不能推断原因。",
            ),
        ],
        "个人基线排除了正在比较的当夜。手表睡眠分期和营养识别都有误差，这些观察不能代替专业医疗判断。",
    ),
    (
        "微信有两种用法",
        "workouts",
        "微信端训练页",
        [
            (
                "只想拍照记餐",
                "管理员部署云函数。打开右上角手表，选「启用微信云识餐」。可选择在本机加密保存。不会读取手表。",
            ),
            (
                "想看手表就配对个人服务",
                "iPhone 与微信各用一枚 10 分钟有效的配对码。在 iPhone 单独确认同步。微信端下拉刷新，核对档案尾号和摘要日期。",
            ),
            (
                "随时暂停",
                "仅看 Apple 健康无需开服务器。共享关闭时，已同步的远端数据仍保留。需要清除远端档案时，请用 iPhone 的删除选项。",
            ),
        ],
        "接入见 mobile/docs/CLOUDBASE.md，费用见 VISION.md。体验包不含服务密钥。肌群图改编自 BodyParts3D，见下方署名。",
    ),
]

CSS = """
*{box-sizing:border-box} html,body{margin:0;padding:0} body{font-family:-apple-system,BlinkMacSystemFont,'Noto Sans CJK SC','PingFang SC',sans-serif;color:#10213b;font-feature-settings:'tnum';-webkit-print-color-adjust:exact}
.brand{display:flex;align-items:center;gap:13px;font-size:21px;font-weight:700;color:#095bc2;line-height:1;letter-spacing:.3px}
.brand img{border-radius:13px;width:47px;height:47px}
.brand .end{margin-left:auto;font-size:16px;font-weight:500;letter-spacing:1px;color:#526887}
.phone{overflow:hidden;border:8px solid #1c263a;border-radius:43px;background:#f3f4f8;box-shadow:0 15px 41px #2e528625,0 0 0 1px #526984;width:100%}
.phone img{display:block;width:100%;height:auto}
h1,h2,h3,p{margin:0}
.sheet,.board{background:linear-gradient(145deg,#fcfdff 6%,#f2f7fe 67%,#eaf1fe);position:relative}
.board{padding:44px 68px 34px;width:1440px}
.hero{display:flex;align-items:center;justify-content:space-between}
.hero h1{font-size:44px;line-height:1.24;letter-spacing:-1px}
.hero span{display:block;color:#536785;font-size:18px;margin-top:8px;text-align:right}
.rail{display:flex;justify-content:space-between;gap:64px;margin:32px 12px 0}
.unit{flex:1;text-align:center;min-width:0}
.unit h2{font-size:26px;margin-top:18px;}
.unit p{font-size:18px;line-height:1.55;color:#4b607e;margin-top:5px}
.credit{font-size:14px;margin:25px 0 0;color:#506584;text-align:center}
@page{size:780px 1080px;margin:0}
.sheet{width:780px;height:1080px;padding:47px 43px 27px;break-after:page;overflow:hidden}
.sheet:last-child{break-after:auto}
.sheet h1{font-size:44px;letter-spacing:-1px;line-height:1.26;margin:31px 0 39px}
.spread{display:grid;grid-template-columns:1fr 326px;gap:42px;align-items:start}
.left{padding-top:5px}
.guidepoint{margin-bottom:27px;break-inside:avoid}
.guidepoint h2{font-size:24px;line-height:1.42;display:flex;align-items:center;gap:11px}
.guidepoint i{display:inline-grid;place-items:center;width:31px;height:31px;background:#1369da;color:white;font:600 17px Helvetica,Arial,sans-serif;border-radius:100%}
.guidepoint p{font-size:19px;line-height:1.67;color:#415570;margin-top:10px;overflow-wrap:anywhere}
.tip{border-left:4px solid #3886e7;padding-left:16px;font-size:17px;line-height:1.6;color:#255386;margin-top:20px}
.figure p{color:#4f627f;text-align:center;font-size:16px;margin:18px auto 0}
.sheet footer{position:absolute;bottom:33px;left:43px;right:43px;padding-top:16px;border-top:1px solid #c9daee;color:#537097;font-size:15px;line-height:1.55}
.sheet footer small{display:block;font-size:12px;margin-top:4px}
a{color:#1c5da5}
"""


def uri(file):
    return "data:image/png;base64," + base64.b64encode(file.read_bytes()).decode()


def brand(icon, tail=""):
    return f'<div class="brand"><img alt="" src="{icon}">腕记　WRIST<span class="end">{tail}</span></div>'


def phone(shots, name, description):
    return f'<div class="phone"><img alt="{escape(description)}" src="{uri(shots / (name + "-390.png"))}"></div>'


def banner(shots, row, icon):
    name, title, panels = row
    head = f'<div class="hero">{brand(icon)}<div><h1>{title}</h1><span>微信小程序模板预览　·　合成数据</span></div></div>'
    figures = "".join(
        f'<div class="unit">{phone(shots, k, d)}<h2>{t}</h2><p>{d}</p></div>' for k, t, d in panels
    )
    credit = (
        '<div class="credit">BodyParts3D © The Database Center for Life Science · CC BY 4.0 · 已精简、镜像与着色，详见 NOTICE.md</div>'
        if name == "Overview"
        else ""
    )
    return f'<section class="board">{head}<div class="rail">{figures}</div>{credit}</section>'


def sheet(shots, row, index, icon):
    title, stem, caption, content, tip = row
    text = "".join(
        f'<div class="guidepoint"><h2><i>{n}</i>{a}</h2><p>{escape(b)}</p></div>'
        for n, (a, b) in enumerate(content, 1)
    )
    tail = "小程序模板模拟渲染 · 仅含示例数据 · 真机体验以各端实际版本为准"
    if stem == "workouts":
        tail += '<small><a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html">BodyParts3D</a> © The Database Center for Life Science · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · 精简、镜像与着色，含示意结构。</small>'
    return f"""<section class="sheet">{brand(icon, "上手指南　 /　 0" + str(index) + "　－　06")}<h1>{title}</h1>
    <div class="spread"><div class="left">{text}<div class="tip">{escape(tip)}</div></div>
    <div class="figure">{phone(shots, stem, caption + "页面示意图")}<p>{caption}</p></div></div><footer>{tail}</footer></section>"""


def render(page, body):
    page.set_content(
        '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>腕记 · iPhone 与微信小程序上手指南</title><style>'
        + CSS
        + "</style><body>"
        + body
        + "</body></html>"
    )
    page.evaluate(
        """async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()))}"""
    )


def main():
    cli = ArgumentParser(description=__doc__)
    cli.add_argument("shots", type=Path)
    cli.add_argument("pdf", type=Path)
    cli.add_argument("--executable")
    args = cli.parse_args()
    icon = uri(ICON)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.executable)
        page = browser.new_page(viewport={"width": 1440, "height": 1400}, device_scale_factor=1)
        for row in BOARDS:
            render(page, banner(args.shots, row, icon))
            page.locator(".board").screenshot(path=ROOT / "docs" / (row[0] + ".png"))
        render(page, "".join(sheet(args.shots, row, i, icon) for i, row in enumerate(GUIDE, 1)))
        margins = page.evaluate(
            """()=>[...document.querySelectorAll('.sheet')].map(x=>Math.floor(x.querySelector('footer').getBoundingClientRect().top-x.querySelector('.spread').getBoundingClientRect().bottom))"""
        )
        print("Footer clearance", margins)
        assert min(margins) > 6
        page.pdf(path=args.pdf, prefer_css_page_size=True, print_background=True, outline=True, tagged=True)
        browser.close()


if __name__ == "__main__":
    main()
