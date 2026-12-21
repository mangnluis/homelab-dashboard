"""Veille du jour : un article informatique et un article IA, tirés de flux RSS.

Le choix est fait une fois par jour (cache mémoire) pour que la page ne change pas
à chaque ouverture. `parse_feed` et `pick` sont des fonctions pures (testées) :
parmi les articles des dernières 24 h, on garde celui dont le sujet est repris par
le plus de sources, puis le plus récent.
"""
import html
import logging
import re
import threading
import time
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

import httpx

log = logging.getLogger("veille")

FEEDS = {
    "info": [
        ("Next", "https://next.ink/feed/free"),
        ("Le Monde Informatique", "https://www.lemondeinformatique.fr/flux-rss/thematique/toutes-les-actualites/rss.xml"),
        ("IT-Connect", "https://www.it-connect.fr/feed/"),
    ],
    "ia": [
        ("Le Monde Informatique", "https://www.lemondeinformatique.fr/flux-rss/thematique/intelligence-artificielle/rss.xml"),
        ("ActuIA", "https://www.actuia.com/feed/"),
        ("Le Monde", "https://www.lemonde.fr/intelligence-artificielle/rss_full.xml"),
    ],
}
HEADERS = {"User-Agent": "homelab-dashboard/1.0 (self-hosted)"}
TIMEOUT_S = 8
RETRY_S = 10 * 60        # délai avant de réessayer quand une catégorie manque
FRESH = timedelta(hours=24)
MAX_AGE = timedelta(days=7)  # week-end, jours fériés : on remonte plus loin
SUMMARY_MAX = 320

# Un sujet IA va dans la catégorie IA, pas dans l'article informatique
AI_RE = re.compile(
    r"\b(IA|AI|LLMs?|GPT\S*|ChatGPT|OpenAI|Anthropic|Claude|Mistral|Gemini|Copilot|agentique|"
    r"intelligence artificielle|machine learning)\b", re.IGNORECASE)
PROMO_RE = re.compile(r"\b(bons? plans?|promos?|soldes|code promo|sponsoris\w+)\b", re.IGNORECASE)
STOPWORDS = {"dans", "pour", "avec", "sans", "plus", "moins", "cette", "leur", "leurs", "elle", "sont", "comment",
             "pourquoi", "entre", "contre", "après", "avant", "vers", "tout", "tous", "fait", "être", "nouveau",
             "nouvelle", "nouveaux", "encore", "aussi", "depuis", "données", "intelligence", "artificielle"}


class VeilleUnavailable(Exception):
    pass


# ------------------------------------------------------------------ mise en forme
def clean_text(raw: str | None) -> str:
    text = html.unescape(re.sub(r"<[^>]+>", " ", html.unescape(raw or "")))
    return re.sub(r"\s+", " ", text).strip()


def shorten(text: str, limit: int = SUMMARY_MAX) -> str:
    if len(text) <= limit:
        return text
    return text[:limit].rsplit(" ", 1)[0].rstrip(" ,;:.") + "…"


def parse_feed(content: bytes, source: str) -> list[dict]:
    """Flux RSS 2.0 -> articles. Ignore ceux sans titre, lien http(s) ou date."""
    if b"<!ENTITY" in content:  # pas d'entités personnalisées (bombe XML)
        raise ValueError("flux avec entités XML refusé")
    out = []
    for item in ET.fromstring(content).iter("item"):
        title = clean_text(item.findtext("title"))
        link = (item.findtext("link") or "").strip()
        try:
            published = parsedate_to_datetime((item.findtext("pubDate") or "").strip())
        except (TypeError, ValueError):
            continue
        if not title or not link.startswith(("https://", "http://")):
            continue
        if published.tzinfo is None:
            published = published.replace(tzinfo=timezone.utc)
        out.append({"title": title, "url": link, "source": source, "published_at": published,
                    "summary": shorten(clean_text(item.findtext("description")))})
    return out


def _keywords(title: str) -> set[str]:
    return {w for w in re.findall(r"\w+", title.lower()) if len(w) >= 4 and w not in STOPWORDS}


def pick(articles: list[dict], category: str, now: datetime) -> dict | None:
    def allowed(a):
        if PROMO_RE.search(a["title"]) or a["published_at"] > now + timedelta(hours=1):
            return False
        return category != "info" or not AI_RE.search(a["title"])

    pool = [a for a in articles if allowed(a) and now - a["published_at"] <= MAX_AGE]
    if not pool:
        return None
    words = {a["url"]: _keywords(a["title"]) for a in pool}

    def coverage(a):
        """Nombre d'autres sources avec au moins deux mots importants en commun."""
        return len({b["source"] for b in pool
                    if b["source"] != a["source"] and len(words[a["url"]] & words[b["url"]]) >= 2})

    fresh = [a for a in pool if now - a["published_at"] <= FRESH]
    if not fresh:
        return max(pool, key=lambda a: a["published_at"])
    return max(fresh, key=lambda a: (coverage(a), a["published_at"]))


# ------------------------------------------------------------------ réseau + cache
def _fetch(feed: tuple[str, str]) -> list[dict]:
    source, url = feed
    try:
        resp = httpx.get(url, headers=HEADERS, timeout=TIMEOUT_S, follow_redirects=True)
        resp.raise_for_status()
        return parse_feed(resp.content, source)
    except (httpx.HTTPError, ValueError, ET.ParseError) as exc:
        log.warning("Flux %s indisponible : %s", source, exc)
        return []


def fetch_category(category: str) -> list[dict]:
    with ThreadPoolExecutor(max_workers=len(FEEDS[category])) as pool:
        return [a for articles in pool.map(_fetch, FEEDS[category]) for a in articles]


# catégorie -> {"day": jour du choix, "article": dernier choix connu, "tried": dernier essai}
_cache: dict[str, dict] = {}
_lock = threading.Lock()


def today() -> dict:
    """{"info": article | None, "ia": article | None}, stable toute la journée. Si les
    flux ne répondent pas, garde le dernier article connu et réessaie 10 min plus tard."""
    now = datetime.now().astimezone()
    out = {}
    with _lock:
        for category in FEEDS:
            entry = _cache.setdefault(category, {"day": None, "article": None, "tried": None})
            waiting = entry["tried"] is not None and time.monotonic() - entry["tried"] < RETRY_S
            if entry["day"] != now.date() and not waiting:
                entry["tried"] = time.monotonic()
                article = pick(fetch_category(category), category, now)
                if article:
                    entry.update(day=now.date(), article=article, tried=None)
            out[category] = entry["article"]
    if not any(out.values()):
        raise VeilleUnavailable("Veille indisponible pour l'instant (flux RSS injoignables)")
    return out
