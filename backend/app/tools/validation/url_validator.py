import asyncio
import ipaddress
import socket
from urllib.parse import urlparse

from app.core.exceptions import URLValidationError

BLOCKED_HOSTNAMES = {
    "localhost",
    "localhost.localdomain",
    "ip6-localhost",
    "ip6-loopback",
}

BLOCKED_SUFFIXES = (
    ".local",
    ".localhost",
    ".internal",
    ".intranet",
    ".home.arpa",
)


def _check_ip_address(ip_value: str) -> None:
    try:
        ip = ipaddress.ip_address(ip_value)
    except ValueError as exc:
        raise URLValidationError("Invalid IP address") from exc

    if (
        not ip.is_global
        or ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    ):
        raise URLValidationError(
            "URL resolves to a private, local or reserved network address"
        )


def _validate_hostname(hostname: str) -> None:
    lowered = hostname.lower().strip(".")

    if lowered in BLOCKED_HOSTNAMES:
        raise URLValidationError("Local hostnames are not permitted")

    if any(lowered.endswith(suffix) for suffix in BLOCKED_SUFFIXES):
        raise URLValidationError("Private hostnames are not permitted")

    try:
        _check_ip_address(lowered)
    except URLValidationError as exc:
        if "Invalid IP address" not in str(exc):
            raise


async def validate_public_url(url: str) -> str:
    if not url or not url.strip():
        raise URLValidationError("URL is empty")

    cleaned = url.strip()
    parsed = urlparse(cleaned)

    if parsed.scheme.lower() not in {"http", "https"}:
        raise URLValidationError("Only http and https URLs are permitted")

    if parsed.username or parsed.password:
        raise URLValidationError("URLs containing credentials are not permitted")

    hostname = parsed.hostname
    if not hostname:
        raise URLValidationError("URL has no hostname")

    _validate_hostname(hostname)

    try:
        infos = await asyncio.to_thread(
            socket.getaddrinfo,
            hostname,
            parsed.port or (443 if parsed.scheme.lower() == "https" else 80),
            type=socket.SOCK_STREAM,
        )
    except OSError as exc:
        raise URLValidationError(f"Could not resolve hostname: {hostname}") from exc

    if not infos:
        raise URLValidationError(f"Could not resolve hostname: {hostname}")

    for info in infos:
        sockaddr = info[4]
        if not sockaddr:
            continue
        _check_ip_address(str(sockaddr[0]))

    return cleaned


def is_valid_public_url_syntax(url: str) -> bool:
    try:
        parsed = urlparse(url)
        if parsed.scheme.lower() not in {"http", "https"}:
            return False
        if not parsed.hostname:
            return False
        _validate_hostname(parsed.hostname)
        return True
    except URLValidationError:
        return False
