"""Back up the same aggregates displayed on the public globe. Never add a view."""
import datetime
import json
import re
import subprocess
from pathlib import Path

SOURCES = (
    "https://yxniu-counter.pages.dev/visits",
    "https://yxniu-visits.niuyx26.workers.dev/visits",
)
SNAPSHOT = Path("visitors.json")


def valid_count(value):
    return type(value) is int and 0 <= value <= 2**53 - 1


def aggregates(data):
    if not isinstance(data, dict):
        raise ValueError("Expected a JSON object")
    people, views, regions = (data.get(key) for key in ("visitors", "views", "regions"))
    if not valid_count(people) or not valid_count(views) or people > views:
        raise ValueError("Invalid totals")
    if not isinstance(regions, dict) or not all(
        re.fullmatch("[A-Z]{2}", code) and valid_count(n) for code, n in regions.items()
    ) or sum(regions.values()) != views:
        raise ValueError("Invalid region totals")
    return {"visitors": people, "views": views, "regions": regions}


def fetch(url):
    raw = subprocess.check_output([
        "curl", "--fail", "--silent", "--show-error", "--max-time", "20",
        "--max-filesize", "32768", "--header", "Origin: https://yxniu.github.io", url,
    ], timeout=25)
    return aggregates(json.loads(raw))


def save(path=SNAPSHOT):
    previous = aggregates(json.loads(path.read_text())) if path.exists() else None
    for url in SOURCES:
        try:
            data = fetch(url)
            if previous and (data["visitors"] < previous["visitors"] or any(
                data["regions"].get(code, 0) < n for code, n in previous["regions"].items()
            )):
                raise ValueError("Refusing a decrease in cumulative counts")
        except (ValueError, subprocess.SubprocessError) as exc:
            print(f"Could not refresh from {url}: {type(exc).__name__}")
            continue
        if previous == data:
            print("Visitor totals are unchanged.")
            return
        data["asOf"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        path.write_text(json.dumps(data, sort_keys=True, indent=2) + "\n", encoding="utf-8")
        print("Saved verified totals and region counts.")
        return
    raise RuntimeError("Both sources failed validation. Keeping the existing snapshot.")


if __name__ == "__main__":
    save()
