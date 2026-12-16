#!/bin/bash
# Local, unsigned simulator build. Never connects to HealthKit or to a service.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "$(uname -s)" != Darwin ]] || ! command -v xcodebuild >/dev/null; then
  echo 'Use a Mac with the full Xcode app and an iOS Simulator SDK.' >&2
  exit 2
fi
xcrun --sdk iphonesimulator --show-sdk-version
tmp="$(mktemp -d -t wrist-apple)"
trap 'rm -rf -- "$tmp"' EXIT
for file in ios/Wrist/{Info.plist,PrivacyInfo.xcprivacy,Wrist.entitlements}; do
  plutil -lint "$file"
done
swift test --package-path ios --scratch-path "$tmp/Swift"
xcodebuild -project ios/Wrist.xcodeproj -scheme Wrist \
  -configuration Debug -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$tmp/Xcode" CODE_SIGNING_ALLOWED=NO build
app="$tmp/Xcode/Build/Products/Debug-iphonesimulator/Wrist.app"
for asset in engine.js atlas.js meal.webp PrivacyInfo.xcprivacy Assets.car; do
  [[ -s "$app/$asset" ]] || { echo "Missing $asset in Wrist.app" >&2; exit 1; }
done
for file in engine.js atlas.js; do
  cmp "$app/$file" "miniprogram/lib/$file"
done
plutil -extract NSHealthShareUsageDescription raw -o - "$app/Info.plist"
echo
echo 'Unsigned simulator build and resources OK. Signing and live HealthKit still need a device.'
