"""Run Agent Reach YouTube and Web searches for authenticated TrendRail actions."""

import hashlib
import hmac
import json
import os
import re
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse


def _ensure_absolute_pythonpath():
    """Keep vendored imports visible when child tools run outside the function root."""
    import yt_dlp

    pkg_root = os.path.dirname(os.path.dirname(os.path.abspath(yt_dlp.__file__)))
    existing = [os.path.abspath(p) for p in os.environ.get("PYTHONPATH", "").split(os.pathsep) if p]
    entries = list(dict.fromkeys([pkg_root, *existing]))
    os.environ["PYTHONPATH"] = os.pathsep.join(entries)


def search(keyword):
    _ensure_absolute_pythonpath()
    from agent_reach.channels.youtube import YouTubeChannel

    # The backend is pinned to its package revision in pyproject.toml.
    rows = YouTubeChannel()._ytdlp_search(query=keyword, limit=10, timeout=20)
    videos = []
    for row in rows:
        raw = row.get("raw") or {}
        video_id = raw.get("id")
        if not isinstance(video_id, str) or not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id):
            continue
        if not row.get("title"):
            continue
        videos.append(
            {
                "id": video_id,
                "title": row["title"][:500],
                "body": (row.get("text") or "")[:500],
                "author": (row.get("author") or "")[:200],
                "views": raw.get("view_count"),
            }
        )
    return videos


def search_web(keyword):
    """Run an Agent Reach Exa web search and return validated public HTTP(S) items."""
    from agent_reach.channels.web import WebChannel

    rows = WebChannel()._exa_search(query=keyword, limit=10, timeout=20)
    items = []
    for row in rows:
        url = (row.get("url") or "").strip()
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            continue
        title = (row.get("title") or parsed.netloc or "").strip()[:500]
        if not title:
            continue
        items.append(
            {
                "url": url[:2000],
                "title": title,
                "body": (row.get("text") or "").strip()[:1500],
                "author": (row.get("author") or parsed.netloc or "").strip()[:200],
                "published": (row.get("published_at") or "").strip()[:64],
            }
        )
    return items


class handler(BaseHTTPRequestHandler):
    def reply(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", "0") or 0)
        except ValueError:
            length = 0
        body = b""
        try:
            if 0 < length <= 4096:
                body = self.rfile.read(length)
        except OSError:
            return self.reply(400, {"error": "invalid_request"})
        secret = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        if os.environ.get("APP_VARIANT", "prod") != "prod" or not secret:
            return self.reply(403, {"error": "disabled"})
        channel = (self.headers.get("X-Reach-Channel") or "youtube").strip()
        if channel not in ("youtube", "web"):
            return self.reply(400, {"error": "invalid_channel"})
        try:
            stamp = self.headers.get("X-Reach-Time", "")
            if not 0 < length <= 4096 or abs(time.time() - int(stamp)) > 60:
                raise ValueError
        except ValueError:
            return self.reply(400, {"error": "invalid_request"})
        digest = hmac.new(
            secret.encode(), f"{channel}-search:{stamp}:".encode() + body, hashlib.sha256
        )
        if not hmac.compare_digest(
            digest.hexdigest().encode(), self.headers.get("X-Reach-Signature", "").encode()
        ):
            return self.reply(403, {"error": "forbidden"})
        try:
            keyword = json.loads(body)["keyword"]
            if (
                not isinstance(keyword, str)
                or not keyword.strip()
                or keyword.strip() == "*"
                or len(keyword) > 256
            ):
                raise ValueError
        except (ValueError, KeyError, TypeError):
            return self.reply(400, {"error": "invalid_keyword"})
        try:
            if channel == "web":
                return self.reply(200, {"items": search_web(keyword)})
            return self.reply(200, {"videos": search(keyword)})
        except Exception as exc:
            code = getattr(exc, "code", "UPSTREAM_ERROR")
            return self.reply(502, {"error": code})


if __name__ == "__main__":
    raw_port = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("REACH_YOUTUBE_PORT", "3002")
    port = int(raw_port)
    if not 1 <= port <= 65535:
        raise ValueError(f"Invalid port: {port}")
    server = ThreadingHTTPServer(("127.0.0.1", port), handler)
    print(f"reach_youtube listening on http://127.0.0.1:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
