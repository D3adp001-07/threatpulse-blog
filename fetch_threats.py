import json
import re
from datetime import datetime, timezone
from pathlib import Path
import feedparser
import requests

RSS_FEEDS = {
    "BleepingComputer": "https://www.bleepingcomputer.com/feed/",
    "The Hacker News": "https://feeds.feedburner.com/TheHackersNews",
    "Dark Reading": "https://www.darkreading.com/rss.xml",
    "SANS ISC": "https://isc.sans.edu/rssfeed.xml",
    "The Record": "https://therecord.media/feed",
    "Krebs on Security": "https://krebsonsecurity.com/feed/",
    "Palo Alto Unit 42": "https://unit42.paloaltonetworks.com/feed/",
    "Google Threat Intel": "https://cloudblog.withgoogle.com/topics/threat-intelligence/rss/",
    "SentinelLabs": "https://www.sentinelone.com/labs/feed/",
    "Cisco Talos": "https://blog.talosintelligence.com/rss/",
}

CISA_KEV_URL = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json"

SEEN_FILE = Path("seen_ids.json")
OUTPUT_FILE = Path("blog_feed.json")


def load_json(filepath, default_value):
    if filepath.exists():
        with open(filepath, "r", encoding="utf-8") as f:
            return json.load(f)
    return default_value


def save_json(filepath, data):
    with open(filepath, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)


def extract_cves(text):
    return sorted(set(re.findall(r"CVE-\d{4}-\d{4,7}", text, re.IGNORECASE)))


def extract_image(entry, raw_html):
    """Extract article thumbnail from RSS media tags or HTML content."""
    if "media_content" in entry and entry.media_content:
        return entry.media_content[0].get("url")
    if "media_thumbnail" in entry and entry.media_thumbnail:
        return entry.media_thumbnail[0].get("url")
    for link in entry.get("links", []):
        if link.get("type", "").startswith("image/"):
            return link.get("href")
    img_match = re.search(r'<img[^>]+src=["\']([^"\']+)["\']', raw_html)
    if img_match:
        return img_match.group(1)
    return None


def clean_text(raw_html, max_len=260):
    text = re.sub(r"<[^>]+>", " ", raw_html)
    text = re.sub(r"\[\.\.\.\]|&#8230;", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    return (text[:max_len].rsplit(" ", 1)[0] + "...") if len(text) > max_len else text


def fetch_rss_news(seen_ids):
    new_items = []
    headers = {"User-Agent": "ThreatPulseAggregator/2.1"}

    for source_name, url in RSS_FEEDS.items():
        print(f"Fetching RSS: {source_name}...")
        try:
            response = requests.get(url, headers=headers, timeout=15)
            feed = feedparser.parse(response.content)

            for entry in feed.entries[:10]:
                item_id = entry.get("link") or entry.get("id")
                if not item_id or item_id in seen_ids:
                    continue

                title = entry.get("title", "No Title").strip()
                raw_summary = entry.get("summary", "") or entry.get("description", "")
                summary = clean_text(raw_summary)
                image_url = extract_image(entry, raw_summary)
                cves = extract_cves(f"{title} {summary}")
                published = entry.get("published") or datetime.now(timezone.utc).isoformat()

                new_items.append({
                    "id": item_id,
                    "type": "news",
                    "source": source_name,
                    "title": title,
                    "summary": summary,
                    "url": item_id,
                    "image": image_url,
                    "cves": cves,
                    "published": published,
                    "fetched_at": datetime.now(timezone.utc).isoformat()
                })
                seen_ids.append(item_id)
        except Exception as e:
            print(f"  [!] Error fetching {source_name}: {e}")

    return new_items


def fetch_cisa_kev(seen_ids):
    print("Fetching CISA KEV Catalog...")
    new_items = []
    try:
        response = requests.get(CISA_KEV_URL, timeout=15)
        response.raise_for_status()
        data = response.json()

        vulns = sorted(
            data.get("vulnerabilities", []),
            key=lambda x: x.get("dateAdded", ""),
            reverse=True
        )

        for vuln in vulns[:12]:
            cve_id = vuln.get("cveID")
            if not cve_id or cve_id in seen_ids:
                continue

            new_items.append({
                "id": cve_id,
                "type": "advisory",
                "source": "CISA KEV",
                "title": f"{cve_id}: {vuln.get('vulnerabilityName')}",
                "summary": f"{vuln.get('shortDescription')} Required Action: {vuln.get('requiredAction')}",
                "url": f"https://nvd.nist.gov/vuln/detail/{cve_id}",
                "image": None,
                "cves": [cve_id],
                "vendor": vuln.get("vendorProject", "Unknown Vendor"),
                "due_date": vuln.get("dueDate"),
                "published": vuln.get("dateAdded"),
                "fetched_at": datetime.now(timezone.utc).isoformat()
            })
            seen_ids.append(cve_id)
    except Exception as e:
        print(f"  [!] Error fetching CISA KEV: {e}")

    return new_items


def main():
    seen_ids = load_json(SEEN_FILE, [])
    existing_feed = load_json(OUTPUT_FILE, [])

    fresh_news = fetch_rss_news(seen_ids)
    fresh_kevs = fetch_cisa_kev(seen_ids)
    all_new = fresh_kevs + fresh_news

    if all_new:
        updated_feed = all_new + existing_feed
        save_json(OUTPUT_FILE, updated_feed)
        save_json(SEEN_FILE, seen_ids)
        print(f"\nSuccess! Added {len(all_new)} new items to {OUTPUT_FILE}.")
    else:
        print("\nNo new items found since the last run.")


if __name__ == "__main__":
    main()