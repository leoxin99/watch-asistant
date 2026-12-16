"""Recreate the checked-in Xcode project without a third-party build generator."""

from pathlib import Path
import hashlib
import json
import sys

ios = Path(__file__).resolve().parents[1] / "ios"
project = ios / "Wrist.xcodeproj"
check = "--check" in sys.argv
nodes = {}


def put(path, text):
    if check:
        if path.read_text() != text:
            raise SystemExit("Regenerate " + str(path))
    else:
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_text(text)


def uid(name):
    return hashlib.sha256(("wrist." + name).encode()).hexdigest()[:24].upper()


def node(ident, kind, **kw):
    key = uid(ident)
    assert key not in nodes
    nodes[key] = {"isa": kind, **kw}
    return key


class Quoted(str):
    pass


def pretty(item, tabs=0):
    if isinstance(item, Quoted):
        return json.dumps(item)
    if isinstance(item, str):
        if item in nodes:
            ref = nodes[item]
            if "fileRef" in ref:
                ref = nodes[ref["fileRef"]]
            return item + " /* " + ref.get("name", ref["isa"]) + " */"
        return item
    if isinstance(item, list):
        return "( " + "".join(pretty(x) + ", " for x in item) + ")"
    prefix = "\t" * tabs
    if item is nodes:
        output = "{\n"
        for kind in sorted({v["isa"] for v in item.values()}):
            output += f"\n/* Begin {kind} section */\n"
            for key, val in item.items():
                if val["isa"] == kind:
                    output += prefix + "\t" + key + " = " + pretty(val, tabs + 1) + ";\n"
            output += f"/* End {kind} section */\n"
        return output + prefix + "}"
    return (
        "{\n"
        + "".join(
            prefix + "\t" + key + " = " + pretty(value, tabs + 1) + ";\n" for key, value in item.items()
        )
        + prefix
        + "}"
    )


paths = [str(p.relative_to(ios)) for sub in ("Core", "Wrist") for p in sorted((ios / sub).glob("*.swift"))]
resources = [
    "Wrist/Assets.xcassets",
    "Wrist/PrivacyInfo.xcprivacy",
    "../miniprogram/lib/engine.js",
    "../miniprogram/lib/atlas.js",
    "../miniprogram/assets/meal.webp",
]
types = {
    ".xcassets": "folder.assetcatalog",
    ".swift": "sourcecode.swift",
    ".js": "sourcecode.javascript",
    ".xcprivacy": "text.xml",
    ".webp": "file",
    ".plist": "text.plist.xml",
    ".entitlements": "text.plist.entitlements",
}
sources, assets, children = [], [], []
for rel in paths + resources + ["Wrist/Info.plist", "Wrist/Wrist.entitlements"]:
    f = ios / rel
    assert f.exists(), rel
    ref = node(
        rel,
        "PBXFileReference",
        lastKnownFileType=types[f.suffix],
        name=Quoted(f.name),
        path=Quoted(rel),
        sourceTree=Quoted("<group>"),
    )
    children.append(ref)
    if rel in resources or rel in paths:
        build = node("build." + rel, "PBXBuildFile", fileRef=ref)
        (assets if rel in resources else sources).append(build)

app = node(
    "app",
    "PBXFileReference",
    explicitFileType="wrapper.application",
    includeInIndex="0",
    path="Wrist.app",
    sourceTree="BUILT_PRODUCTS_DIR",
)
prods = node("products", "PBXGroup", children=[app], name="Products", sourceTree=Quoted("<group>"))
root = node("root", "PBXGroup", children=children + [prods], sourceTree=Quoted("<group>"))
phases = [
    node(
        name,
        "PBX" + name + "BuildPhase",
        buildActionMask="2147483647",
        files=files,
        runOnlyForDeploymentPostprocessing="0",
    )
    for name, files in (("Sources", sources), ("Frameworks", []), ("Resources", assets))
]
base = dict(
    CLANG_ENABLE_MODULES="YES",
    CLANG_ENABLE_OBJC_ARC="YES",
    SDKROOT="iphoneos",
    IPHONEOS_DEPLOYMENT_TARGET="17.0",
    SWIFT_VERSION="5.0",
    ENABLE_USER_SCRIPT_SANDBOXING="YES",
)
settings = dict(
    CODE_SIGN_STYLE="Automatic",
    CODE_SIGN_ENTITLEMENTS=Quoted("Wrist/Wrist.entitlements"),
    PRODUCT_BUNDLE_IDENTIFIER=Quoted("org.example.wrist.private"),
    PRODUCT_NAME=Quoted("$(TARGET_NAME)"),
    CURRENT_PROJECT_VERSION="1",
    MARKETING_VERSION="0.1.0",
    INFOPLIST_FILE="Wrist/Info.plist",
    GENERATE_INFOPLIST_FILE="NO",
    TARGETED_DEVICE_FAMILY="1",
    SUPPORTED_PLATFORMS=Quoted("iphoneos iphonesimulator"),
    SUPPORTS_MACCATALYST="NO",
    ASSETCATALOG_COMPILER_APPICON_NAME="AppIcon",
    LD_RUNPATH_SEARCH_PATHS=[Quoted("$(inherited)"), Quoted("@executable_path/Frameworks")],
)


def config(name, opts):
    configs = []
    for mode in ("Debug", "Release"):
        values = dict(opts)
        if name == "project":
            if mode == "Debug":
                values.update(
                    ONLY_ACTIVE_ARCH="YES",
                    SWIFT_OPTIMIZATION_LEVEL=Quoted("-Onone"),
                    SWIFT_ACTIVE_COMPILATION_CONDITIONS=Quoted("DEBUG $(inherited)"),
                    ENABLE_TESTABILITY="YES",
                    DEBUG_INFORMATION_FORMAT="dwarf",
                )
            else:
                values.update(
                    DEBUG_INFORMATION_FORMAT=Quoted("dwarf-with-dsym"),
                    SWIFT_COMPILATION_MODE="wholemodule",
                    SWIFT_OPTIMIZATION_LEVEL=Quoted("-O"),
                )
        configs.append(node(name + mode, "XCBuildConfiguration", name=mode, buildSettings=values))
    return node(
        name + "configs",
        "XCConfigurationList",
        buildConfigurations=configs,
        defaultConfigurationIsVisible="0",
        defaultConfigurationName="Release",
    )


target = node(
    "target",
    "PBXNativeTarget",
    buildConfigurationList=config("target", settings),
    buildPhases=phases,
    buildRules=[],
    dependencies=[],
    name="Wrist",
    productName="Wrist",
    productReference=app,
    productType=Quoted("com.apple.product-type.application"),
)
attribs = dict(
    LastSwiftUpdateCheck="1600",
    LastUpgradeCheck="1600",
    BuildIndependentTargetsInParallel="1",
    TargetAttributes={
        target: dict(
            CreatedOnToolsVersion="16.0", SystemCapabilities={"com.apple.HealthKit": {"enabled": "1"}}
        )
    },
)
rootobj = node(
    "project",
    "PBXProject",
    attributes=attribs,
    buildConfigurationList=config("project", base),
    compatibilityVersion=Quoted("Xcode 14.0"),
    developmentRegion=Quoted("zh-Hans"),
    hasScannedForEncodings="0",
    knownRegions=[Quoted("zh-Hans"), "en", "Base"],
    mainGroup=root,
    productRefGroup=prods,
    projectDirPath=Quoted(""),
    projectRoot=Quoted(""),
    targets=[target],
)
text = pretty(dict(archiveVersion="1", classes={}, objectVersion="56", objects=nodes, rootObject=rootobj))
put(project / "project.pbxproj", "// !$*UTF8*$!\n" + text + "\n")
ref = f'<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="{target}" BuildableName="Wrist.app" BlueprintName="Wrist" ReferencedContainer="container:Wrist.xcodeproj"/>'
run = f'<BuildableProductRunnable runnableDebuggingMode="0">{ref}</BuildableProductRunnable>'
put(
    project / "xcshareddata/xcschemes/Wrist.xcscheme",
    f"""<?xml version="1.0" encoding="UTF-8"?>
<Scheme LastUpgradeVersion="1600" version="1.7">
  <BuildAction parallelizeBuildables="YES" buildImplicitDependencies="YES">
    <BuildActionEntries>
      <BuildActionEntry buildForTesting="YES" buildForRunning="YES" buildForProfiling="YES" buildForArchiving="YES" buildForAnalyzing="YES">{ref}</BuildActionEntry>
    </BuildActionEntries>
  </BuildAction>
  <TestAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.DebuggerFoundation.Launcher.LLDB" shouldUseLaunchSchemeArgsEnv="YES"><Testables/></TestAction>
  <LaunchAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.DebuggerFoundation.Launcher.LLDB" launchStyle="0" useCustomWorkingDirectory="NO" ignoresPersistentStateOnLaunch="NO" debugDocumentVersioning="YES" debugServiceExtension="internal" allowLocationSimulation="NO">{run}</LaunchAction>
  <ProfileAction buildConfiguration="Release" shouldUseLaunchSchemeArgsEnv="YES" savedToolIdentifier="" useCustomWorkingDirectory="NO" debugDocumentVersioning="YES">{run}</ProfileAction>
  <AnalyzeAction buildConfiguration="Debug"/>
  <ArchiveAction buildConfiguration="Release" revealArchiveInOrganizer="YES"/>
</Scheme>
""",
)
print(len(paths), "Swift files,", len(resources), "resources, iPhone iOS 17+")
