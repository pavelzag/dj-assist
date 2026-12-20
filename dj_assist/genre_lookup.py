"""Online genre lookup for tracks whose files carry no usable genre tag.

Two free sources, no account needed:

* Deezer: search the track, then read its album's genres. Broad but with good
  coverage ("Electro", "Dance", "Rock").
* MusicBrainz: the artist's community tags, which are often more specific
  ("psytrance", "deep house") but also include non-genre words ("british").

Both results are stored together in ``tracks.genre_lookup`` (e.g.
``"Electro; psytrance; trance"``); the app's genre normaliser picks the most
specific known genre from that text and ignores the rest. ``""`` marks "looked
up, nothing found", so a track is never looked up twice. Only artist and title
are sent, with a generic user agent.
"""

from __future__ import annotations

import json
import re
import sys
import time
from difflib import SequenceMatcher
from pathlib import Path
from typing import Callable, Optional

import requests

USER_AGENT = "DJ-Assist/1.0 (desktop music library app)"
TIMEOUT = 10
DEEZER = "https://api.deezer.com"
MUSICBRAINZ = "https://musicbrainz.org/ws/2"


class LookupUnavailable(Exception):
    """Network failure: stop and leave the remaining tracks for a later run."""


def _clean_title(title: str) -> str:
    text = re.sub(r"\[[^\]]*\]", " ", title or "")          # [YouTube ids], [Liquid DnB]
    text = re.sub(r"\((?:\d+|original[^)]*|extended[^)]*|radio[^)]*|club[^)]*|remaster[^)]*)\)", " ", text, flags=re.I)
    text = re.sub(r"\(\s*\d+\s*\)$", " ", text)
    text = re.sub(r"\s+-\s+(original|extended|radio)\s+(mix|edit|version).*$", " ", text, flags=re.I)
    return re.sub(r"\s+", " ", text).strip(" -–")


def _primary_artist(artist: str) -> str:
    first = re.split(r",|&| x | feat\.?| ft\.?| vs\.?| and ", artist or "", maxsplit=1, flags=re.I)[0]
    return first.strip()


def _norm(value: str) -> str:
    return re.sub(r"[^a-z0-9а-яё]+", " ", (value or "").lower()).strip()


def _similar(left: str, right: str) -> float:
    a, b = _norm(left), _norm(right)
    if not a or not b:
        return 0.0
    if a == b or a in b or b in a:
        return 1.0
    return SequenceMatcher(None, a, b).ratio()


def _split_from_filename(path: str) -> tuple[str, str]:
    stem = Path(path).stem
    if " - " in stem:
        artist, title = stem.split(" - ", 1)
        return artist.strip(), title.strip()
    return "", stem.strip()


class _Http:
    def __init__(self) -> None:
        self.session = requests.Session()
        self.session.headers["User-Agent"] = USER_AGENT
        self._last_mb = 0.0

    def get(self, url: str, params: dict | None = None, *, musicbrainz: bool = False) -> Optional[dict]:
        # MusicBrainz often answers 503 when busy; one short retry is enough,
        # since Deezer usually has an answer anyway.
        attempts = 2 if musicbrainz else 3
        for attempt in range(attempts):
            if musicbrainz:
                # MusicBrainz allows about one request per second.
                wait = 1.1 - (time.monotonic() - self._last_mb)
                if wait > 0:
                    time.sleep(wait)
                self._last_mb = time.monotonic()
            try:
                response = self.session.get(url, params=params, timeout=TIMEOUT)
            except requests.RequestException as error:
                if attempt == attempts - 1:
                    raise LookupUnavailable(str(error)) from error
                time.sleep(1.5 * (attempt + 1))
                continue
            if response.status_code in (429, 503):
                if attempt < attempts - 1:
                    time.sleep(1.5)
                continue
            if not response.ok:
                return None
            try:
                return response.json()
            except ValueError:
                return None
        return None


def _deezer_genres(http: _Http, artist: str, title: str) -> list[str]:
    query = f"{artist} {title}".strip()
    data = http.get(f"{DEEZER}/search", {"q": query, "limit": 5}) or {}
    best = None
    for item in data.get("data") or []:
        artist_score = _similar(artist, (item.get("artist") or {}).get("name", "")) if artist else 1.0
        title_score = _similar(title, item.get("title_short") or item.get("title") or "")
        if artist_score >= 0.8 and title_score >= 0.6:
            best = item
            break
    if not best:
        return []
    album_id = (best.get("album") or {}).get("id")
    if not album_id:
        return []
    album = http.get(f"{DEEZER}/album/{album_id}") or {}
    return [genre.get("name", "") for genre in (album.get("genres") or {}).get("data") or [] if genre.get("name")]


def _musicbrainz_tags(http: _Http, artist: str, cache: dict[str, list[str]]) -> list[str]:
    key = _norm(artist)
    if not key:
        return []
    if key in cache:
        return cache[key]
    try:
        data = http.get(f"{MUSICBRAINZ}/artist/", {"query": f'artist:"{artist}"', "limit": 3, "fmt": "json"}, musicbrainz=True) or {}
    except LookupUnavailable:
        return []  # MusicBrainz is optional; Deezer failures stop the run.
    tags: list[str] = []
    for candidate in data.get("artists") or []:
        if int(candidate.get("score") or 0) < 90 or _similar(artist, candidate.get("name", "")) < 0.9:
            continue
        ranked = sorted(candidate.get("tags") or [], key=lambda tag: -int(tag.get("count") or 0))
        tags = [str(tag.get("name", "")) for tag in ranked[:8] if tag.get("name")]
        break
    cache[key] = tags
    return tags


def lookup_genre(http: _Http, artist: str, title: str, path: str, artist_cache: dict[str, list[str]]) -> str:
    if not title.strip() and path:
        artist, title = _split_from_filename(path)
    artist = _primary_artist(artist)
    title = _clean_title(title)
    if not title:
        return ""
    found = _deezer_genres(http, artist, title)
    found += _musicbrainz_tags(http, artist, artist_cache)
    seen: set[str] = set()
    unique = [g for g in found if not (g.lower() in seen or seen.add(g.lower()))]
    return "; ".join(unique)[:300]


def run_lookup(db, tracks: list[dict], emit: Callable[[dict], None]) -> dict:
    """Look up each track and store the result. ``tracks``: id, artist, title, path."""
    from .db import Track

    http = _Http()
    artist_cache: dict[str, list[str]] = {}
    total = len(tracks)
    done = found = 0
    stopped = ""
    emit({"event": "start", "total": total})
    session = db.get_session()
    try:
        for item in tracks:
            try:
                genre = lookup_genre(http, item.get("artist", ""), item.get("title", ""), item.get("path", ""), artist_cache)
            except LookupUnavailable as error:
                stopped = str(error)[:200]
                break
            track = session.get(Track, int(item["id"]))
            if track is not None:
                track.genre_lookup = genre
                session.commit()
            done += 1
            if genre:
                found += 1
            emit({"event": "progress", "done": done, "total": total, "found": found, "track_id": item["id"]})
    finally:
        session.close()
    summary = {"event": "done", "done": done, "total": total, "found": found, "stopped": stopped}
    emit(summary)
    return summary


def emit_json(event: dict) -> None:
    sys.stdout.write(json.dumps(event) + "\n")
    sys.stdout.flush()
