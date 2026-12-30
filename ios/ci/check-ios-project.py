#!/usr/bin/env python3
"""Structural checks for the SlabOrRaw iOS project. Does not need Apple credentials."""

from __future__ import annotations

import plistlib
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BUNDLE_ID = "com.colinmccracken.slaborraw"
failures: list[str] = []


def check(condition: bool, message: str) -> None:
    if not condition:
        failures.append(message)


def main() -> int:
    capacitor = (ROOT / "capacitor.config.ts").read_text(encoding="utf-8")
    check(f"appId: '{BUNDLE_ID}'" in capacitor, "capacitor.config.ts appId is wrong")
    check("appName: 'SlabOrRaw'" in capacitor, "capacitor.config.ts appName is wrong")
    check("server:" not in capacitor and "url:" not in capacitor, "capacitor config must not set server.url")

    pbx = (ROOT / "ios/App/App.xcodeproj/project.pbxproj").read_text(encoding="utf-8")
    check(pbx.count(f"PRODUCT_BUNDLE_IDENTIFIER = {BUNDLE_ID};") == 2, "bundle id is not set on Debug and Release")

    info = plistlib.loads((ROOT / "ios/App/App/Info.plist").read_bytes())
    check(info.get("CFBundleDisplayName") == "SlabOrRaw", "display name is not SlabOrRaw")
    check(bool(info.get("NSCameraUsageDescription")), "camera usage string is missing")
    check(info.get("ITSAppUsesNonExemptEncryption") is False, "export compliance flag is not false")

    icon = ROOT / "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png"
    data = icon.read_bytes()
    width, height, _depth, color_type = struct.unpack(">IIBB", data[16:26])
    check((width, height) == (1024, 1024), f"app icon is {width}x{height}")
    check(color_type == 2, "app icon must be opaque RGB")

    workflow = (ROOT / "ios/ci/slaborraw-testflight.yml").read_text(encoding="utf-8")
    for needle in (
        "repository: cmack95953/slaborraw",
        "macos-26",
        "secrets.ASC_KEY_ID",
        "secrets.IOS_DIST_CERT_P12_BASE64",
        "ios/ci/ensure-bundle-id.py",
        "npx cap sync ios",
        "fastlane ios beta",
        BUNDLE_ID,
    ):
        check(needle in workflow, f"workflow is missing {needle}")
    check("gg.ripz.slaborraw" not in workflow, "workflow still uses the old bundle id")

    script = (ROOT / "ios/ci/ensure-bundle-id.py").read_text(encoding="utf-8")
    check(BUNDLE_ID in script, "bundle-id script does not use com.colinmccracken.slaborraw")

    if failures:
        print("iOS project check failed:", file=sys.stderr)
        for failure in failures:
            print(f"- {failure}", file=sys.stderr)
        return 1
    print(f"iOS project structure ok ({BUNDLE_ID})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
