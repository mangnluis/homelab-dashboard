"""Veille du jour : un outil informatique et un outil IA, tirés de flux RSS.

On cherche des outils à utiliser, pas de l'actualité : chaque source a un filtre
(`keep`) qui ne garde que les présentations d'outils. Un choix par jour et par
catégorie, enregistré en base : la page ne change pas à chaque ouverture et un
outil déjà proposé ne revient pas. `parse_feed`, les filtres et `pick` sont purs.
"""
import html
import logging
import re
import threading
import time
import xml.etree.ElementTree as ET
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import VeillePick

log = logging.getLogger("veille")

HEADERS = {"User-Agent": "homelab-dashboard/1.0 (self-hosted)"}
TIMEOUT_S = 8
RETRY_S = 10 * 60            # délai avant de réessayer quand aucun outil n'a été trouvé
MAX_AGE = timedelta(days=180)  # un outil reste utile plus longtemps qu'une actualité
SUMMARY_MAX = 320

PROMO_RE = re.compile(r"\b(bons? plans?|promos?|soldes|code promo|sponso\w*)\b", re.IGNORECASE)
AI_RE = re.compile(r"\b(IA|AI|LLMs?|GPT\S*|ChatGPT|OpenAI|Claude|Mistral|Gemini|Copilot|Codex|Ollama|agents?|MCP|"
                   r"llama\S*)\b", re.IGNORECASE)

def justgeek(a: dict) -> bool:
    """Présentations de logiciels et d'extensions, sans les actualités."""
    return "logiciels" in a["tags"] and "actualités" not in a["tags"] and not title_ai(a)


def tagged(tag: str) -> Callable[[dict], bool]:
    return lambda a: tag in a["tags"]


def bdm_ia(a: dict) -> bool:
    return any(re.search(r"\bia\b", t) for t in a["tags"])


def is_ai(a: dict) -> bool:
    return bool(AI_RE.search(f"{a['title']} {a['summary']}"))


def title_ai(a: dict) -> bool:
    return bool(AI_RE.search(a["title"]))


@dataclass(frozen=True)
class Feed:
    source: str
    url: str
    keep: Callable[[dict], bool] = lambda _a: True
    lang: str = "fr"


# Par ordre de préférence : la source suivante ne sert que si les précédentes
# n'ont plus d'outil inédit. Pas de Korben : déjà lu par ailleurs.
FEEDS = {
    "info": [
        Feed("JustGeek", "https://www.justgeek.fr/feed/", justgeek),
        Feed("Cachem", "https://www.cachem.fr/feed/", tagged("logiciels")),
        Feed("Belginux", "https://belginux.com/rss/", tagged("applications")),
        Feed("Noted", "https://noted.lol/rss/", lang="en"),
    ],
    "ia": [
        Feed("Product Hunt", "https://www.producthunt.com/feed?category=artificial-intelligence", is_ai, lang="en"),
        Feed("BDM Outils", "https://www.blogdumoderateur.com/tools/feed/", bdm_ia),
        Feed("Show HN", "https://hnrss.org/show?points=100", title_ai, lang="en"),
    ],
}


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


ATOM = "{http://www.w3.org/2005/Atom}"


def _date(raw: str) -> datetime | None:
    """Date RSS (RFC 822) ou Atom (ISO 8601)."""
    for parse in (parsedate_to_datetime, datetime.fromisoformat):
        try:
            value = parse(raw.strip())
        except (TypeError, ValueError):
            continue
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    return None


def _fields(root: ET.Element):
    """(titre, lien, description, date, mots-clés) de chaque entrée, RSS 2.0 ou Atom."""
    for i in root.iter("item"):
        yield (i.findtext("title"), i.findtext("link"), i.findtext("description"), i.findtext("pubDate"),
               [c.text for c in i.findall("category")])
    for e in root.iter(ATOM + "entry"):
        link = next((x.get("href") for x in e.findall(ATOM + "link") if x.get("rel", "alternate") == "alternate"), None)
        yield (e.findtext(ATOM + "title"), link, e.findtext(ATOM + "summary") or e.findtext(ATOM + "content"),
               e.findtext(ATOM + "published") or e.findtext(ATOM + "updated"),
               [c.get("term") for c in e.findall(ATOM + "category")])


def parse_feed(content: bytes, feed: Feed) -> list[dict]:
    """Flux -> articles. Ignore ceux sans titre, lien http(s) ou date."""
    if b"<!ENTITY" in content:  # pas d'entités personnalisées (bombe XML)
        raise ValueError("flux avec entités XML refusé")
    out = []
    for raw_title, raw_link, raw_summary, raw_date, tags in _fields(ET.fromstring(content)):
        title = clean_text(raw_title).removeprefix("Show HN: ")
        link = (raw_link or "").strip()
        published = _date(raw_date or "")
        if not title or not published or not link.startswith(("https://", "http://")):
            continue
        summary = clean_text(raw_summary).removesuffix("Discussion | Link").strip()  # Product Hunt
        if summary.startswith("Article URL:"):  # hnrss : liens et compteurs, pas un résumé
            summary = ""
        out.append({"title": title, "url": link, "source": feed.source, "lang": feed.lang,
                    "published_at": published, "summary": shorten(summary),
                    "tags": {clean_text(t).lower() for t in tags}})
    return out


def pick(feeds: list[tuple[Feed, list[dict]]], shown: set[str], now: datetime) -> dict | None:
    """Outil inédit le plus récent de la première source qui en a un."""
    for feed, articles in feeds:
        pool = [a for a in articles
                if a["url"] not in shown and not PROMO_RE.search(a["title"])
                and timedelta(hours=-1) <= now - a["published_at"] <= MAX_AGE and feed.keep(a)]
        if pool:
            return max(pool, key=lambda a: a["published_at"])
    return None


# ------------------------------------------------------------------ réseau + base
def _fetch(feed: Feed) -> list[dict]:
    try:
        resp = httpx.get(feed.url, headers=HEADERS, timeout=TIMEOUT_S, follow_redirects=True)
        resp.raise_for_status()
        return parse_feed(resp.content, feed)
    except (httpx.HTTPError, ValueError, ET.ParseError) as exc:
        log.warning("Flux %s indisponible : %s", feed.source, exc)
        return []


def fetch_category(category: str) -> list[tuple[Feed, list[dict]]]:
    feeds = FEEDS[category]
    with ThreadPoolExecutor(max_workers=len(feeds)) as pool:
        return list(zip(feeds, pool.map(_fetch, feeds)))


_tried: dict[str, float] = {}  # catégorie -> dernier essai sans résultat
_lock = threading.Lock()


def today(db: Session) -> dict:
    """{"info": outil | None, "ia": outil | None}, stable toute la journée. Sans outil
    inédit (ou flux injoignables), garde le dernier proposé et réessaie 10 min plus tard."""
    now = datetime.now().astimezone()
    out = {}
    with _lock:
        for category in FEEDS:
            last = db.scalars(select(VeillePick).where(VeillePick.category == category)
                              .order_by(VeillePick.day.desc()).limit(1)).first()
            waiting = category in _tried and time.monotonic() - _tried[category] < RETRY_S
            if (last is None or last.day != now.date()) and not waiting:
                shown = set(db.scalars(select(VeillePick.url)))
                article = pick(fetch_category(category), shown, now)
                if article:
                    data = {k: v for k, v in article.items() if k != "tags"}
                    data["published_at"] = article["published_at"].isoformat()
                    last = VeillePick(day=now.date(), category=category, url=article["url"], article=data)
                    db.add(last)
                    db.commit()
                    _tried.pop(category, None)
                else:
                    _tried[category] = time.monotonic()
            out[category] = last.article if last else None
    if not any(out.values()):
        raise VeilleUnavailable("Veille indisponible pour l'instant (flux RSS injoignables)")
    return out
