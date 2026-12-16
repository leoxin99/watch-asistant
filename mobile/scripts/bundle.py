"""Build the identical, offline library used by both clients."""

from pathlib import Path
import subprocess
import sys
import argparse

root = Path(__file__).resolve().parents[1]
args = argparse.ArgumentParser()
args.add_argument("--check", action="store_true")
args.add_argument("--esbuild", default="esbuild")
cfg = args.parse_args()
exe = str(Path(cfg.esbuild).absolute()) if "/" in cfg.esbuild else cfg.esbuild
if subprocess.check_output([exe, "--version"], text=True).strip() != "0.25.12":
    sys.exit("Use esbuild 0.25.12")
js = subprocess.check_output(
    [
        exe,
        "shared/engine.mjs",
        "--bundle",
        "--format=iife",
        "--global-name=WristEngine",
        "--target=es2018",
        "--charset=utf8",
        "--minify",
        "--legal-comments=none",
    ],
    cwd=root,
    encoding="utf-8",
)
script = (
    "// Generated from shared/engine.mjs. Both clients use this file.\n"
    + js
    + '\nif(typeof module!=="undefined" && module.exports) module.exports=WristEngine;\n'
)
dest = root / "miniprogram/lib/engine.js"
if cfg.check:
    if dest.read_text(encoding="utf-8") != script:
        sys.exit("Rebuild engine.js")
else:
    dest.write_text(script, encoding="utf-8", newline="\n")
print("Offline engine", len(script.encode()), "bytes")

for module, name, path in [("shared/lib/geometry.mjs", "WristShapes", "atlas")]:
    js = subprocess.check_output(
        [
            exe,
            module,
            "--bundle",
            "--format=iife",
            "--global-name=" + name,
            "--target=es2018",
            "--charset=utf8",
            "--minify",
            "--legal-comments=none",
        ],
        cwd=root,
        encoding="utf-8",
    )
    script = (
        "// BodyParts3D, © The Database Center for Life Science. Adapted under CC BY 4.0. See NOTICE.md.\n"
        + js
        + '\nif(typeof module!=="undefined" && module.exports) module.exports='
        + name
        + ";\n"
    )
    dest = root / ("miniprogram/lib/" + path + ".js")
    if cfg.check:
        if dest.read_text(encoding="utf-8") != script:
            sys.exit("Rebuild " + path)
    else:
        dest.write_text(script, encoding="utf-8", newline="\n")
    print("Muscle geometry", len(script.encode()), "bytes")
