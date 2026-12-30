#!/usr/bin/env python3
"""Install the App Store Connect API key for Fastlane.

Reads ASC_KEY_ID, ASC_ISSUER_ID, and ASC_KEY_P8. Writes the key outside the
repo and records ASC_KEY_PATH in GITHUB_ENV. The private key is never printed.
"""

from __future__ import annotations

import os
import pathlib
import stat
import sys


def normalize_pem(raw: str) -> str:
    text = raw.replace("\r\n", "\n").replace("\r", "\n").strip()
    if text.startswith('"') and text.endswith('"'):
        text = text[1:-1].strip()
    if "BEGIN PRIVATE KEY" in text and text.count("\n") < 2 and "\\n" in text:
        text = text.replace("\\n", "\n").strip()
    if not text.endswith("\n"):
        text += "\n"
    return text


def install() -> pathlib.Path:
    key_id = os.environ.get("ASC_KEY_ID", "").strip()
    issuer_id = os.environ.get("ASC_ISSUER_ID", "").strip()
    raw = os.environ.get("ASC_KEY_P8", "")
    if not key_id or not issuer_id or not raw.strip():
        sys.stderr.write("ASC_KEY_ID, ASC_ISSUER_ID, and ASC_KEY_P8 must be set.\n")
        raise SystemExit(1)
    if len(key_id) != 10 or not key_id.isalnum():
        sys.stderr.write("ASC_KEY_ID is set but is not a 10-character key id.\n")
        raise SystemExit(1)
    if len(issuer_id) != 36:
        sys.stderr.write("ASC_ISSUER_ID is set but is not a UUID.\n")
        raise SystemExit(1)

    pem = normalize_pem(raw)
    if "BEGIN PRIVATE KEY" not in pem or "END PRIVATE KEY" not in pem:
        sys.stderr.write("ASC_KEY_P8 is set but is not a PEM private key.\n")
        raise SystemExit(1)

    directory = pathlib.Path.home() / "private_keys"
    directory.mkdir(mode=0o700, exist_ok=True)
    directory.chmod(0o700)
    path = directory / f"AuthKey_{key_id}.p8"
    path.write_text(pem, encoding="utf-8")
    path.chmod(stat.S_IRUSR | stat.S_IWUSR)

    github_env = os.environ.get("GITHUB_ENV")
    if github_env:
        with open(github_env, "a", encoding="utf-8") as handle:
            handle.write(f"ASC_KEY_PATH={path}\n")
    print("App Store Connect API key installed.")
    return path


if __name__ == "__main__":
    install()
