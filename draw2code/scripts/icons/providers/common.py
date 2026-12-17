"""Shared types and helpers for provider icon sources (stdlib only)."""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Callable, Iterable, Optional

USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) draw2code-icon-fetcher"


@dataclass(frozen=True)
class IconEntry:
    """One icon selected from an archive."""
    member: str      # path inside the zip archive
    category: str    # human readable category, e.g. "Compute"
    name: str        # human readable icon name, e.g. "Amazon EC2"
    kind: str        # service | resource | group | category | product


@dataclass
class Archive:
    """An official archive. `discover` finds the current URL on the provider page."""
    page_url: str
    link_pattern: str          # regex matched against the page HTML
    fallback_url: str          # pinned URL used if discovery fails
    select: Callable[[Iterable[str]], list[IconEntry]] = field(repr=False)


@dataclass
class ProviderSource:
    id: str
    title: str
    license_url: str
    license_note: str
    archives: list[Archive]


def slug(text: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9]+", "-", text).strip("-").lower()
    return s or "icon"


def humanize(text: str) -> str:
    """'Amazon-EC2_Instance' -> 'Amazon EC2 Instance'."""
    text = re.sub(r"[-_]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


ACRONYMS = {"ai", "api", "apis", "cdn", "dns", "gke", "gpu", "iam", "iot", "kms", "nat", "sql", "tpu", "vm",
            "vms", "vpc", "vpn", "ml", "ids", "hpc", "sap", "sdk", "devops", "automl", "bigquery", "ip", "ssd", "hsm",
            "ekm", "os", "gce", "iot", "qna"}
SPECIAL = {"iot": "IoT", "qna": "QnA", "devops": "DevOps", "automl": "AutoML", "bigquery": "BigQuery", "apis": "APIs", "vms": "VMs"}


def title_words(text: str) -> str:
    """'ai + machine learning' -> 'AI + Machine Learning' (word level, acronym aware)."""
    def fix(word: str) -> str:
        low = word.lower()
        if low in SPECIAL:
            return SPECIAL[low]
        if low in ACRONYMS:
            return low.upper()
        return word[:1].upper() + word[1:] if word.islower() else word
    return " ".join(fix(w) for w in humanize(text).split(" "))


def is_junk(member: str) -> bool:
    return "__MACOSX" in member or member.endswith(".DS_Store") or member.endswith("/")


def first(pattern: str, text: str) -> Optional[str]:
    m = re.search(pattern, text)
    return m.group(0) if m else None
