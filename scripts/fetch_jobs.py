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
# Keep the public collector a candidate source. Only the browser has the résumé.
INDIA = re.compile(r"\b(?:india|bengaluru|bangalore|hyderabad|gurugram|gurgaon|noida|delhi|mumbai|pune|chennai|ahmedabad|kolkata|jaipur|kochi|chandigarh|indore|bhubaneswar|thiruvananthapuram|mohali|vadodara|nagpur|visakhapatnam|coimbatore|mysuru|mysore|thane|goa|surat|lucknow|rajkot|madurai|kozhikode|trivandrum|ernakulam|bhopal|vijayawada|karnataka|telangana|maharashtra|tamil nadu|kerala|gujarat|uttar pradesh|west bengal|andhra pradesh|rajasthan|haryana|odisha|madhya pradesh|assam|delhi ncr)\b", re.I)
DESIGN = re.compile(r"\b(?:(?:product|interaction|(?:user )?experience|user interface|ux|ui|design systems?)\s+design(?:ers?)?|design(?:er)?\s*[,/:]?\s*(?:ux|ui|product design|design systems?)|(?:ui[\s/&]+ux|ux[\s/&]+ui)\s*$)\b", re.I)
EXCLUDED = re.compile(r"\b(?:engineer(?:ing)?|developer|architect|manager|product owner|researcher|writer|recruiter|artist|intern(?:ship)?|trainee|junior|jr|graduate|entry level|fresher|industrial|mechanical|physical product|hardware|fashion|graphic|instructional|learning experience|employee experience|customer experience|design ops|recruitment|director|head of)\b", re.I)
REMOTE_INDIA = re.compile(
    r"\b(?:location\s*[:–-]|remote (?:within|from|in)|work from anywhere in|"
    r"open to (?:candidates|applicants) (?:based )?in|must be based in)\s*(?:remote[, -]+)?india\b", re.I
)

def get_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Jobplus/1.0 (personal job discovery)"})
    with urllib.request.urlopen(req, timeout=25) as response:
        return json.loads(response.read().decode("utf-8"))

def clean(value):
    value = re.sub(r"<[^>]+>", " ", unescape(str(value or "")))
    return re.sub(r"\s+", " ", value).strip()

def normalize(title, company, location, description, url, source, date, mode="Not stated"):
    title, company, location = clean(title), clean(company), clean(location)
    description = clean(description)
    role = re.sub(r"[-–—]", " ", title)
    if not company or not url or not DESIGN.search(role) or EXCLUDED.search(role):
        return None
    place = location
    if re.search(r"\b(?:excluding|except|not (?:open|available) (?:to|in)|must (?:live|reside|be based) outside) india\b", f"{place} {description}", re.I):
        return None
    titled_india = location.lower() in ("", "remote", "see listing", "not stated", "worldwide") and re.search(
        r"(?:^|[,(/|–—-])\s*(?:remote[ /-]*)?india\b", title, re.I
    )
    if not (INDIA.search(place) or titled_india or REMOTE_INDIA.search(description)):
        return None
    city = "Hyderabad" if "hyderabad" in location.lower() else location.split(",")[0].strip()
    return {
        "id": re.sub(r"[^a-zA-Z0-9]", "", url)[-48:],
        "description": description[:8000], "fit": None, "role": title, "company": company,
        "status": "Not applied", "appliedOn": None, "recruiterResponse": "",
        "location": location or "Not stated", "city": city or "Not stated",
        "posted": "Recently listed", "experience": "Not stated", "mode": mode,
        "why": "Compare this listing with your saved résumé in Jobplus.",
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

# Only public recruitment feeds. No account, résumé or profile data goes to employers.
BOARD_GROUPS = {
    "Greenhouse": {
        "coherehealth":"Cohere Health", "starrez":"StarRez", "smartsheet":"Smartsheet",
        "karat":"Karat", "razorpaysoftwareprivatelimited":"Razorpay", "bitgo":"BitGo",
        "phonepe":"PhonePe", "meesho":"Meesho", "postman":"Postman", "twilio":"Twilio",
        "mongodb":"MongoDB", "okta":"Okta", "rubrik":"Rubrik", "databricks":"Databricks",
        "stripe":"Stripe", "coinbase":"Coinbase", "airbnb":"Airbnb", "gitlab":"GitLab",
        "zscaler":"Zscaler", "confluent":"Confluent", "coursera":"Coursera", "grafanalabs":"Grafana Labs",
        "cloudflare":"Cloudflare", "sprinklr":"Sprinklr", "elastic":"Elastic", "hellofresh":"HelloFresh",
        "freshworks":"Freshworks", "groww":"Groww", "browserstack":"BrowserStack",
        "gleanwork":"Glean", "dbtlabsinc":"dbt Labs", "hackerrank":"HackerRank",
        "mixpanel":"Mixpanel", "workato":"Workato", "atlan":"Atlan", "thoughtworks":"Thoughtworks",
        "moveworks":"Moveworks", "highspot":"Highspot", "nutanix":"Nutanix", "docusign":"Docusign",
    },
    "Lever": {
        "cred":"CRED", "meesho":"Meesho", "dreamsports":"Dream Sports", "sprinto":"Sprinto",
        "atlan":"Atlan", "paytm":"Paytm", "quizizz":"Wayground", "zeotap":"Zeotap",
        "porter":"Porter", "plumhq":"Plum", "jumpcloud":"JumpCloud", "inmobi":"InMobi",
        "whatfix":"Whatfix", "highspot":"Highspot", "safetyculture":"SafetyCulture",
    },
    "Ashby": {
        "deel":"Deel", "remote":"Remote", "notion":"Notion", "rippling":"Rippling",
        "browserstack":"BrowserStack", "postman":"Postman", "mercor":"Mercor",
        "supabase":"Supabase", "vimeo":"Vimeo", "replit":"Replit", "zapier":"Zapier",
        "sentry":"Sentry", "elevenlabs":"ElevenLabs", "linear":"Linear", "vanta":"Vanta",
    }
}


def fetch_board(source, slug, company):
    urls = {
        "Greenhouse": f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true",
        "Lever": f"https://api.lever.co/v0/postings/{slug}?mode=json",
        "Ashby": f"https://api.ashbyhq.com/posting-api/job-board/{slug}",
    }
    data = get_json(urls[source])
    rows = data if source == "Lever" else data["jobs"]
    if not isinstance(rows, list):
        raise ValueError("Invalid job list")
    jobs = []
    for item in rows:
        title = item.get("title") or item.get("text") or ""
        if not DESIGN.search(re.sub(r"[-–—]", " ", title)) or item.get("isListed") is False:
            continue
        if source == "Greenhouse":
            location = (item.get("location") or {}).get("name")
            desc, url = item.get("content"), item.get("absolute_url")
            posted = item.get("first_published")
        elif source == "Lever":
            location = (item.get("categories") or {}).get("location")
            sections = [item.get("descriptionPlain"), *(x.get("content") for x in item.get("lists", [])), item.get("additionalPlain")]
            desc, url = " ".join(filter(None, sections)), item.get("hostedUrl")
            posted = item.get("createdAt")
        else:
            location = ", ".join(filter(None, [item.get("location"), *(x.get("location") for x in (item.get("secondaryLocations") or []))]))
            desc, url = item.get("descriptionPlain"), item.get("jobUrl")
            posted = item.get("publishedAt")
        if not (url or "").startswith("https://"):
            continue
        mode = item.get("workplaceType") or ("Remote" if item.get("isRemote") else "Not stated")
        job = normalize(title, company, location, desc, url, source, posted, mode)
        if not job:
            continue
        prefix = {"Greenhouse":"gh", "Lever":"lever", "Ashby":"ashby"}[source]
        if item.get("id"):
            job["id"] = f"{prefix}-{slug}-{item['id']}"
        job["board"] = source + "/" + slug
        if isinstance(posted, str) and re.match(r"^\d{4}-\d\d-\d\d", posted):
            job["posted"] = posted[:10]
        jobs.append(job)
    return jobs


def refresh_boards(by_url):
    from concurrent.futures import ThreadPoolExecutor, as_completed
    completed = set()
    additions = {}
    failures = []
    with ThreadPoolExecutor(max_workers=5) as pool:
        tasks = {pool.submit(fetch_board, source, slug, company): source + "/" + slug
                 for source, group in BOARD_GROUPS.items() for slug, company in group.items()}
        for task in as_completed(tasks):
            board = tasks[task]
            try:
                jobs = task.result()
            except Exception:
                failures.append(board)
                continue
            completed.add(board)
            for job in jobs:
                url = job["url"]
                prior = by_url.get(url)
                if prior and (not prior.get("board") or prior.get("status") != "Not applied"):
                    prior["description"] = job["description"] or prior.get("description", "")
                    continue
                if prior:
                    job["foundOn"] = prior.get("foundOn") or job["foundOn"]
                additions[url] = job
    # Remove expired syndicated jobs only after a successful response from their board.
    for url, job in list(by_url.items()):
        if job.get("board") in completed and job.get("status") == "Not applied" and url not in additions:
            del by_url[url]
    for url in sorted(additions):
        by_url[url] = additions[url]
    return {"checked": len(completed), "unavailable": sorted(failures)}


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
    boards = refresh_boards(by_url)
    jobs = sorted(by_url.values(), key=lambda j: (j.get("fit") or 0), reverse=True)
    payload = {
        "updated": datetime.now().astimezone().isoformat(timespec="seconds"),
        "profile": old.get("profile", PROFILE),
        "odds": old.get("odds", {}),
        "jobs": jobs,
        "oddsNote": old.get("oddsNote", "Funnel estimates are illustrative, not predictions."),
        "refresh": {"sources": ["Arbeitnow", "Remotive", *BOARD_GROUPS], "boards": boards, "errors": errors,
                    "note": "LinkedIn is not scraped. Add an authorized job-feed/API integration for LinkedIn-sourced results."}
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    print(f"Jobplus refreshed: {len(jobs)} records; source errors: {len(errors)}")

if __name__ == "__main__":
    main()
