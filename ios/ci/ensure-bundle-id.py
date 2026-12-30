#!/usr/bin/env python3
"""Register com.colinmccracken.slaborraw through the App Store Connect API when it is missing.

The API can create a bundle id. It cannot create the App Store Connect app record.
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

BUNDLE_ID = "com.colinmccracken.slaborraw"
BUNDLE_NAME = "SlabOrRaw"


def token() -> str:
    try:
        import jwt
    except ImportError as error:
        raise SystemExit("PyJWT is required to call the App Store Connect API.") from error

    key_id = os.environ["ASC_KEY_ID"].strip()
    issuer = os.environ["ASC_ISSUER_ID"].strip()
    path = os.environ["ASC_KEY_PATH"].strip()
    with open(path, encoding="utf-8") as handle:
        private_key = handle.read()
    now = int(time.time())
    return jwt.encode(
        {"iss": issuer, "iat": now, "exp": now + 1100, "aud": "appstoreconnect-v1"},
        private_key,
        algorithm="ES256",
        headers={"kid": key_id, "typ": "JWT"},
    )


def request(method: str, url: str, body: dict | None = None) -> dict:
    data = None if body is None else json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {token()}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req) as response:
            raw = response.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")
        raise SystemExit(f"App Store Connect API {method} {url} failed: {error.code} {detail}") from error


def main() -> None:
    query = urllib.parse.urlencode({"filter[identifier]": BUNDLE_ID, "limit": "1"})
    found = request("GET", f"https://api.appstoreconnect.apple.com/v1/bundleIds?{query}")
    if found.get("data"):
        print(f"Bundle id {BUNDLE_ID} is already registered.")
        return

    request(
        "POST",
        "https://api.appstoreconnect.apple.com/v1/bundleIds",
        {
            "data": {
                "type": "bundleIds",
                "attributes": {
                    "identifier": BUNDLE_ID,
                    "name": BUNDLE_NAME,
                    "platform": "IOS",
                },
            }
        },
    )
    print(f"Registered bundle id {BUNDLE_ID}.")


if __name__ == "__main__":
    if not os.environ.get("ASC_KEY_PATH"):
        sys.stderr.write("ASC_KEY_PATH is missing. Install the API key first.\n")
        raise SystemExit(1)
    main()
