"""Build an offline cabin with the optional Wrist dashboard.

Use the wrist/ directory from leoxin99/xinlei-portfolio commit
cc7cf4f97f9954d605e3d3982c418407ecf0a0d7. No credentials or personal files.
"""
import argparse
import base64
import hashlib
import re
from pathlib import Path

import fjord

ASSETS = ("app.js", "engine.js", "atlas.js", "figure.js", "app.css", "index.html",
          "meal.webp", "icon.png", "fjord.png", "LICENSE.txt", "credits.html")
# Only this audited client may run alongside imported health summaries.
DIGEST = "30ce9ca447744ca0dbb591fa62379924b2419280b21ac31774a24ca025449b1e"
BAR = """
#dashboard {padding:0;position:fixed;inset:0;margin:0;width:100%;height:100%;
  max-width:100%;max-height:100%;background:#f5f6fa;border:0;overflow:hidden}
#dashboard iframe {width:100%;flex:1;min-height:0;border:0;display:block;color-scheme:light}
#dashboard .viewHeader {display:flex;align-items:center;justify-content:space-between;
  flex:none;background:#0f3044;color:#e9ffff;padding:max(env(safe-area-inset-top),4px)
  max(env(safe-area-inset-right),15px) 4px max(env(safe-area-inset-left),10px);gap:10px}
#dashboard .viewHeader button {padding:0 6px;font-weight:600}
#dashboard .viewHeader span {font-size:.86rem;line-height:1.3;text-align:right;color:#afffee}
#viewWrist {margin:12px 0 3px;min-height:44px}
"""
ACTION = """const wristLink = btn("在腕记查看趋势与训练", () =>
      launchWrist(archive,day,source==="模拟数据"), "watch", "wide primary");
    wristLink.id="viewWrist";
    content.append(wristLink);"""


def replace_once(text, before, after):
    if text.count(before) != 1:
        raise ValueError("Client or cabin layout has changed. Review the integration.")
    return text.replace(before, after, 1)


def view(folder):
    if any((folder / name).is_symlink() for name in ASSETS):
        raise ValueError("Use regular files from the documented client revision.")
    files = {name: (folder / name).read_bytes() for name in ASSETS}
    if hashlib.sha256(b"\0".join(files.values())).hexdigest() != DIGEST:
        raise ValueError("Unrecognised dashboard. Use the documented Wrist revision.")
    def text(name):
        return files[name].decode("utf-8")
    def uri(name):
        return ("data:image/" + name.split(".")[-1] + ";base64,"
                + base64.b64encode(files[name]).decode("ascii"))

    markup = text("index.html")
    body = markup[markup.index("<body>"):markup.index("</body>")]
    body = body.replace('href="../#watch" class="logo" aria-label="腕记 · 返回个人主页"',
                        'href="#leave" class="logo" aria-label="腕记 · 返回小屋"')
    body = re.sub(r'<a href="\.\./watch\.html#cabin".*?个人主页</a>',
                  '<a href="#leave">返回极光小屋</a>', body, flags=re.S)
    body = body.replace('src="icon.png"', 'src="' + uri("icon.png") + '"')
    css = text("app.css").replace("'fjord.png'", "'" + uri("fjord.png") + "'")
    css += "\n.night .note{text-wrap:balance;word-break:normal}"
    app = text("app.js")
    app = app[:app.index("  prep()\n  route()\n  if ('serviceWorker'")]
    app += (fjord.ASSETS / "wrist-child.js").read_text(encoding="utf-8") + "\n})()\n"
    app = replace_once(app, "    if (tab !== i) history.pushState(null, '', '#' + tabs[i])", "")
    app = app.replace('src="meal.webp"', 'src="' + uri("meal.webp") + '"')
    app = app.replace('<a href="credits.html"', '<a target="_blank" rel="noopener" href="credits.html"')
    app = app.replace('href="credits.html"', 'href="https://xinlei99.com/wrist/credits.html"')
    app = app.replace("download('wrist-example.json', { ...E('demo').archive, example: true })",
                      "download('wrist-example.json', { ...data.archive, example: true })")
    scripts = [text(name) for name in ("engine.js", "atlas.js", "figure.js")] + [app]
    if any("</script" in s.lower() for s in scripts) or "../" in body:
        raise ValueError("Unsafe or unhandled embedded resource.")
    hashes = " ".join("'sha256-" + base64.b64encode(hashlib.sha256(s.encode()).digest()).decode() + "'"
                      for s in scripts)
    policy = ("default-src 'none'; script-src " + hashes + "; style-src 'unsafe-inline'; "
              "img-src data:; base-uri 'none'; object-src 'none'; connect-src 'none'; form-action 'none'")
    return ('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
            '<meta name="referrer" content="no-referrer">'
            '<meta http-equiv="Content-Security-Policy" content="' + policy + '">'
            '<title>腕记</title><style>' + css + '</style></head>' + body
            + "".join("<script>" + script + "</script>" for script in scripts)
            + '</body></html>')


def build(folder):
    # No API for injecting a snapshot or a live server into a shareable build.
    page = fjord.standalone()
    page = replace_once(page, "/* optional-wrist-view */",
                        (fjord.ASSETS / "wrist-view.js").read_text(encoding="utf-8"))
    page = replace_once(page, "/* optional-wrist-action */", ACTION)
    page = replace_once(page, "</head>", "<style>" + BAR + "</style></head>")
    # Stamp only after verifying the full asset list, including licence and credits.
    embedded = fjord.inline_json(view(folder))
    terms = (folder / "LICENSE.txt").read_text(encoding="utf-8")
    attribution = ("<!--\nWrist\n" + terms
                   + "\nBodyParts3D, The Database Center for Life Science, CC BY 4.0. "
                   "Selected, simplified, mirrored and colored surfaces. "
                   "https://xinlei99.com/wrist/credits.html\n-->")
    return replace_once(page, '</body>', attribution
                        + '\n<script id="wristSource" type="application/json">'
                        + embedded + '</script>\n</body>')


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("client", type=Path, help="The audited wrist/ directory")
    parser.add_argument("output", type=Path, help="New standalone .html file")
    args = parser.parse_args()
    html = build(args.client)
    with args.output.open("x", encoding="utf-8", newline="\n") as output:
        output.write(html)
