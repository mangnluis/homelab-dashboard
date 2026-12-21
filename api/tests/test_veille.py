from datetime import datetime, timedelta, timezone

import pytest

from app.services import veille

NOW = datetime(2026, 12, 21, 11, 0, tzinfo=timezone.utc)


def art(title, source="A", hours=1):
    return {"title": title, "url": f"https://x.fr/{source}/{title}", "source": source,
            "summary": "", "published_at": NOW - timedelta(hours=hours)}


@pytest.fixture(autouse=True)
def empty_cache():
    veille._cache.clear()


def test_parse_feed_cleans_html_and_skips_invalid_items():
    xml = """<?xml version="1.0" encoding="utf-8"?><rss><channel><title>Flux</title>
    <item><title><![CDATA[L&#8217;IA avance]]></title><link>https://x.fr/1</link>
      <description><![CDATA[<p>Un <b>résumé</b></p>]]></description><pubDate>Mon, 21 Dec 2026 09:28:00 +0000</pubDate></item>
    <item><title>Lien piégé</title><link>javascript:alert(1)</link><pubDate>Mon, 21 Dec 2026 09:28:00 +0000</pubDate></item>
    <item><title>Sans date</title><link>https://x.fr/2</link></item>
    </channel></rss>""".encode()
    [a] = veille.parse_feed(xml, "X")
    assert (a["title"], a["summary"], a["url"]) == ("L’IA avance", "Un résumé", "https://x.fr/1")


def test_parse_feed_refuses_entities():
    with pytest.raises(ValueError):
        veille.parse_feed(b'<!DOCTYPE r [<!ENTITY a "b">]><rss/>', "X")


def test_shorten_cuts_on_a_word():
    assert veille.shorten("un deux trois", 9) == "un deux…"


def test_pick_prefers_topic_covered_by_several_sources():
    shared = art("Faille critique chez Fortinet exploitée", "A", 5)
    pool = [art("Un sujet isolé", "A", 1), shared, art("Fortinet corrige une faille", "B", 6)]
    assert veille.pick(pool, "info", NOW) is shared


def test_pick_info_skips_ai_and_promos():
    keep = art("Linux 7.2 est disponible", hours=8)
    pool = [art("OpenAI lance un modèle"), art("L’IA au bureau"), art("Bon plan : un SSD"), keep]
    assert veille.pick(pool, "info", NOW) is keep


def test_pick_falls_back_to_latest_of_the_week():
    recent = art("Vendredi", hours=60)
    assert veille.pick([art("Mercredi", hours=100), recent, art("Vieux", hours=400)], "ia", NOW) is recent
    assert veille.pick([art("Vieux", hours=400)], "ia", NOW) is None


def test_today_is_chosen_once_a_day(monkeypatch):
    calls = []

    def fake(category):
        calls.append(category)
        return [{**art("Sujet"), "published_at": datetime.now(timezone.utc)}]

    monkeypatch.setattr(veille, "fetch_category", fake)
    assert veille.today() == veille.today()
    assert calls == ["info", "ia"]


def test_today_unavailable_does_not_hammer_feeds(monkeypatch):
    calls = []
    monkeypatch.setattr(veille, "fetch_category", lambda c: calls.append(c) or [])
    for _ in range(2):
        with pytest.raises(veille.VeilleUnavailable):
            veille.today()
    assert calls == ["info", "ia"]
