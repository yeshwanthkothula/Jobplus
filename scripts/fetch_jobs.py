#!/usr/bin/env python3
"""Refresh Jobplus from public job-board APIs (no LinkedIn scraping)."""
from __future__ import annotations
import json, re, urllib.request
from datetime import datetime, timezone
from html import unescape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "jobs.json"
PROFILE = {
    "name": "Yeshwanth Kothula",
    "title": "Senior Product Designer",
    "experienceYears": 7.5,
    "base": "Hyderabad",
}
KEYWORDS = {
    "product design": 5, "product designer": 7, "ux": 4, "ui": 3,
    "figma": 5, "design system": 5, "design systems": 5, "prototype": 3,
    "accessibility": 3, "wcag": 3, "saas": 2, "ai": 3, "mcp": 2,
    "user research": 2, "interaction design": 3, "visual design": 2,
    "service design": 2, "frontend": 1, "web": 1,
}
ROLE_TERMS = ("product designer", "ux designer", "ui/ux", "user experience designer",
              "interaction designer", "design lead", "experience designer")

def get_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Jobplus/1.0 (personal job discovery)"})
    with urllib.request.urlopen(req, timeout=25) as response:
        return json.loads(response.read().decode("utf-8"))

def clean(value):
    value = re.sub(r"<[^>]+>", " ", str(value or ""))
    return re.sub(r"\s+", " ", unescape(value)).strip()

def score(title, description):
    text = (title + " " + description).lower()
    points = sum(weight for term, weight in KEYWORDS.items() if term in text)
    role_bonus = 18 if any(term in title.lower() for term in ROLE_TERMS) else 0
    return min(98, round((points + role_bonus) / 65 * 100))

def normalize(title, company, location, description, url, source, date, mode="Not stated"):
    title, company, location = clean(title), clean(company), clean(location)
    description = clean(description)
    fit = score(title, description)
    if not title or not company or not url or fit < 22:
        return None
    city = "Hyderabad" if "hyderabad" in location.lower() else location.split(",")[0].strip()
    return {
        "id": re.sub(r"[^a-zA-Z0-9]", "", url)[-48:],
        "description": description[:8000], "fit": fit / 100, "role": title, "company": company,
        "status": "Not applied", "appliedOn": None, "recruiterResponse": "",
        "location": location or "Not stated", "city": city or "Not stated",
        "posted": "Recently listed", "experience": "Not stated", "mode": mode,
        "why": "Matched against the Jobplus product-design keyword profile. Review the description and requirements before applying.",
        "watch": "", "url": url, "source": source,
        "foundOn": datetime.now().astimezone().date().isoformat(), "tracked": "match",
    }

def fetch_arbeitnow():
    rows = []
    for page in range(1, 4):
        data = get_json(f"https://www.arbeitnow.com/api/job-board-api?page={page}")
        for item in data.get("data", []):
            rows.append(normalize(item.get("title"), item.get("company_name"),
                item.get("location"), item.get("description"), item.get("url"),
                "Arbeitnow", item.get("created_at"), "Remote" if item.get("remote") else "Not stated"))
    return rows

def fetch_remotive():
    data = get_json("https://remotive.com/api/remote-jobs?category=design&limit=100")
    rows = []
    for item in data.get("jobs", []):
        rows.append(normalize(item.get("title"), item.get("company_name"),
            item.get("candidate_required_location") or "Remote",
            item.get("description"), item.get("url"), "Remotive",
            item.get("publication_date"), "Remote"))
    return rows

def main():
    old = json.loads(OUT.read_text()) if OUT.exists() else {}
    # Keep existing manually curated/application-tracked records; merge new feed items.
    existing = old.get("jobs", [])
    by_url = {j.get("url"): j for j in existing if j.get("url")}
    errors = []
    for name, fetcher in (("Arbeitnow", fetch_arbeitnow), ("Remotive", fetch_remotive)):
        try:
            for job in fetcher():
                if job and job["url"] in by_url:
                    by_url[job["url"]]["description"] = job["description"]
                elif job:
                    by_url[job["url"]] = job
        except Exception as exc:
            errors.append(f"{name}: {type(exc).__name__}: {exc}")
    jobs = sorted(by_url.values(), key=lambda j: (j.get("fit") or 0), reverse=True)
    payload = {
        "updated": datetime.now().astimezone().isoformat(timespec="seconds"),
        "profile": old.get("profile", PROFILE),
        "odds": old.get("odds", {}),
        "jobs": jobs,
        "oddsNote": old.get("oddsNote", "Funnel estimates are illustrative, not predictions."),
        "refresh": {"sources": ["Arbeitnow", "Remotive"], "errors": errors,
                    "note": "LinkedIn is not scraped. Add an authorized job-feed/API integration for LinkedIn-sourced results."}
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    print(f"Jobplus refreshed: {len(jobs)} records; source errors: {len(errors)}")

if __name__ == "__main__":
    main()
