"""Bounded HTTP helper for collectors: timeouts, size caps, safe hosts, JSON only."""

from __future__ import annotations

import ipaddress
import json
import socket
import urllib.request
from urllib.parse import urlparse

USER_AGENT = "TrendRailCollector/0.2 (+https://trendrail.vercel.app)"
MAX_BYTES = 2_000_000
TIMEOUT_SECONDS = 15
MAX_REDIRECTS = 5
_ALLOWED_SCHEMES = frozenset({"http", "https"})
_LOCALHOST_NAMES = frozenset({"localhost", "localhost.localdomain"})


class TransportError(RuntimeError):
    """Transport-level failure; the gate reports this as transport_error."""


def _blocked_address(address: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped is not None:
        address = address.ipv4_mapped
    return (
        address.is_private
        or address.is_loopback
        or address.is_link_local
        or address.is_reserved
        or address.is_multicast
        or address.is_unspecified
        or not address.is_global
    )


def _blocked_host(host: str | None) -> bool:
    """Offline check: localhost names and IP literals only, never DNS."""
    if not host:
        return True
    name = host.strip().rstrip(".").lower()
    if not name or name in _LOCALHOST_NAMES:
        return True
    try:
        return _blocked_address(ipaddress.ip_address(name))
    except ValueError:
        return False


def _blocked_network_host(host: str | None) -> bool:
    """DNS-checking variant used before network requests; fails closed."""
    if _blocked_host(host):
        return True
    name = (host or "").strip().rstrip(".").lower()
    try:
        ipaddress.ip_address(name)
    except ValueError:
        pass
    else:
        return False
    try:
        infos = socket.getaddrinfo(name, None)
    except (OSError, UnicodeError):
        return True
    addresses = []
    for info in infos:
        try:
            addresses.append(ipaddress.ip_address(info[4][0]))
        except (IndexError, ValueError):
            return True
    if not addresses:
        return True
    return any(_blocked_address(address) for address in addresses)


class _SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Validate scheme and resolved destination before following a redirect hop."""

    max_redirections = MAX_REDIRECTS

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        parsed = urlparse(newurl)
        if parsed.scheme not in _ALLOWED_SCHEMES or _blocked_network_host(parsed.hostname):
            raise TransportError("blocked redirect")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch_json(
    url: str,
    *,
    timeout: int = TIMEOUT_SECONDS,
    max_bytes: int = MAX_BYTES,
) -> dict:
    parsed = urlparse(url)
    if parsed.scheme not in _ALLOWED_SCHEMES or _blocked_network_host(parsed.hostname):
        raise TransportError("blocked URL")

    request = urllib.request.Request(
        url,
        headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
    )
    opener = urllib.request.build_opener(_SafeRedirectHandler())
    try:
        with opener.open(request, timeout=timeout) as response:
            if _blocked_network_host(urlparse(response.geturl()).hostname):
                raise TransportError("blocked redirect")
            if response.headers.get_content_type() != "application/json":
                raise TransportError("unexpected content type")
            body = response.read(max_bytes + 1)
    except TransportError:
        raise
    except Exception as exc:  # noqa: BLE001 - normalize urllib errors
        raise TransportError(str(exc)) from exc

    if len(body) > max_bytes:
        raise TransportError("response too large")
    try:
        payload = json.loads(body)
    except json.JSONDecodeError as exc:
        raise TransportError("invalid JSON") from exc
    if not isinstance(payload, dict):
        raise TransportError("JSON root is not an object")
    return payload
