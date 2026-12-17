"""Azure Architecture Icons (https://learn.microsoft.com/azure/architecture/icons/)."""
from __future__ import annotations

import posixpath
import re
from typing import Iterable

from .common import Archive, IconEntry, ProviderSource, humanize, is_junk, title_words


def select(members: Iterable[str]) -> list[IconEntry]:
    out: list[IconEntry] = []
    for m in members:
        if is_junk(m) or not m.lower().endswith(".svg"):
            continue
        parts = m.split("/")
        if "Icons" not in parts:
            continue
        i = parts.index("Icons")
        if len(parts) < i + 3:
            continue
        category = title_words(parts[i + 1])
        base = posixpath.splitext(parts[-1])[0]
        # 00009-icon-service-Log-Analytics-Workspaces
        name = re.sub(r"^\d+-icon-service-", "", base)
        out.append(IconEntry(m, category, humanize(name), "service"))
    return out


PROVIDER = ProviderSource(
    id="azure",
    title="Microsoft Azure",
    license_url="https://learn.microsoft.com/en-us/azure/architecture/icons/",
    license_note=(
        "Microsoft permits use of the Azure icons in architectural diagrams, training materials "
        "and documentation. Read the icon terms on the page above before any other use."
    ),
    archives=[
        Archive(
            page_url="https://learn.microsoft.com/en-us/azure/architecture/icons/",
            link_pattern=r"https://arch-center\.azureedge\.net/icons/Azure_Public_Service_Icons_V\d+\.zip",
            fallback_url="https://arch-center.azureedge.net/icons/Azure_Public_Service_Icons_V25.zip",
            select=select,
        )
    ],
)
