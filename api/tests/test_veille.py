from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.models import VeillePick
from app.services import veille
from app.services.veille import Feed

NOW = datetime(2026, 12, 21, 11, 0, tzinfo=timezone.utc)
FEED = Feed("X", "https://x.fr/feed")


def art(title, hours=1, tags=(), now=NOW):
    return {"title": title, "url": f"https://x.fr/{title}", "source": "X", "lang": "fr", "summary": "",
            "published_at": now - timedelta(hours=hours), "tags": set(tags)}


@pytest.fixture
def db():
    veille._tried.clear()
    engine = create_engine("sqlite://")
    VeillePick.__table__.create(engine)
    with Session(engine) as session:
        yield session


def rss(items):
    return f'<?xml version="1.0" encoding="utf-8"?><rss><channel>{items}</channel></rss>'.encode()


def test_parse_feed_cleans_html_and_skips_invalid_items():
    when = "<pubDate>Mon, 21 Dec 2026 09:28:00 +0000</pubDate>"
    [a] = veille.parse_feed(rss(f"""
      <item><title><![CDATA[L&#8217;outil]]></title><link>https://x.fr/1</link><category>Self-Hosting</category>
        <description><![CDATA[<p>Un <b>résumé</b></p>]]></description>{when}</item>
      <item><title>Lien piégé</title><link>javascript:alert(1)</link>{when}</item>
      <item><title>Sans date</title><link>https://x.fr/2</link></item>"""), FEED)
    assert (a["title"], a["summary"], a["url"], a["tags"]) == ("L’outil", "Un résumé", "https://x.fr/1", {"self-hosting"})


def test_parse_feed_cleans_show_hn():
    [a] = veille.parse_feed(rss("""<item><title>Show HN: Egron</title><link>https://github.com/a/egron</link>
      <description>Article URL: https://github.com/a/egron Points: 120</description>
      <pubDate>Mon, 21 Dec 2026 09:28:00 +0000</pubDate></item>"""), FEED)
    assert (a["title"], a["summary"]) == ("Egron", "")


def test_parse_feed_refuses_entities():
    with pytest.raises(ValueError):
        veille.parse_feed(b'<!DOCTYPE r [<!ENTITY a "b">]><rss/>', FEED)


def test_shorten_cuts_on_a_word():
    assert veille.shorten("un deux trois", 9) == "un deux…"


def test_parse_feed_reads_atom():
    [a] = veille.parse_feed("""<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Helmo</title>
      <link rel="alternate" href="https://ph.com/helmo"/><published>2026-12-14T01:28:13-08:00</published>
      <content type="html">&lt;p&gt;Your coding agents&lt;/p&gt; &lt;a href="x"&gt;Discussion&lt;/a&gt; | Link</content>
      </entry></feed>""".encode(), FEED)
    assert (a["title"], a["url"], a["summary"]) == ("Helmo", "https://ph.com/helmo", "Your coding agents")
    assert a["published_at"] == datetime(2026, 12, 14, 9, 28, 13, tzinfo=timezone.utc)


def test_filters_keep_tools_only():
    assert veille.justgeek(art("Arke : un explorateur de fichiers", tags={"logiciels", "open source"}))
    assert not veille.justgeek(art("Les meilleures applications de 2026", tags={"actualités", "logiciels"}))
    assert not veille.justgeek(art("Un client ChatGPT", tags={"logiciels"}))
    assert veille.bdm_ia(art("Creatify", tags={"agents ia"}))
    assert not veille.bdm_ia(art("Lightspeed", tags={"caisse"}))


def test_pick_takes_latest_unseen_of_first_source():
    old, new, promo = art("Ancien", 50), art("Récent", 5), art("Bon plan : un outil", 1)
    feeds = [(FEED, [old, new, promo]), (FEED, [art("Autre source", 1)])]
    assert veille.pick(feeds, set(), NOW) is new
    assert veille.pick(feeds, {new["url"]}, NOW) is old
    assert veille.pick(feeds, {new["url"], old["url"]}, NOW)["title"] == "Autre source"
    assert veille.pick([(FEED, [art("Trop vieux", 24 * 200)])], set(), NOW) is None


def test_today_is_chosen_once_and_never_repeats(db, monkeypatch):
    calls = []

    def fake(category):
        calls.append(category)
        now = datetime.now(timezone.utc)
        return [(FEED, [art(f"{category} 1", 1, now=now), art(f"{category} 2", 2, now=now)])]

    monkeypatch.setattr(veille, "fetch_category", fake)
    first = veille.today(db)
    assert veille.today(db) == first
    assert calls == ["info", "ia"]
    for row in db.query(VeillePick):  # le lendemain
        row.day = date.today() - timedelta(days=1)
    db.commit()
    assert first["info"]["title"] == "info 1"
    assert veille.today(db)["info"]["title"] == "info 2"


def test_today_keeps_last_pick_when_feeds_fail(db, monkeypatch):
    db.add(VeillePick(day=date.today() - timedelta(days=1), category="ia", url="u", article={"title": "Hier"}))
    db.commit()
    monkeypatch.setattr(veille, "fetch_category", lambda c: [])
    assert veille.today(db) == {"info": None, "ia": {"title": "Hier"}}


def test_today_unavailable_does_not_hammer_feeds(db, monkeypatch):
    calls = []
    monkeypatch.setattr(veille, "fetch_category", lambda c: calls.append(c) or [])
    for _ in range(2):
        with pytest.raises(veille.VeilleUnavailable):
            veille.today(db)
    assert calls == ["info", "ia"]
