"""AWS Architecture Icons (https://aws.amazon.com/architecture/icons/)."""
from __future__ import annotations

import posixpath
import re
from typing import Iterable

from .common import Archive, IconEntry, ProviderSource, humanize, is_junk

SERVICE_SIZE = "64"


def _category(dirname: str, prefix: str) -> str:
    return humanize(dirname[len(prefix):] if dirname.startswith(prefix) else dirname)


def select(members: Iterable[str]) -> list[IconEntry]:
    out: list[IconEntry] = []
    for m in members:
        if is_junk(m) or not m.lower().endswith(".svg"):
            continue
        parts = m.split("/")
        base = posixpath.splitext(parts[-1])[0]
        top = parts[0]
        if top.startswith("Architecture-Service-Icons") and len(parts) >= 4:
            # Architecture-Service-Icons_X/Arch_Compute/64/Arch_Amazon-EC2_64.svg
            if parts[2] != SERVICE_SIZE:
                continue
            name = re.sub(r"^Arch_|_\d+$", "", base)
            out.append(IconEntry(m, _category(parts[1], "Arch_"), humanize(name), "service"))
        elif top.startswith("Resource-Icons"):
            # Resource-Icons_X/Res_Compute/Res_Amazon-EC2_Instance_48.svg
            if "_Dark" in base:
                continue
            name = re.sub(r"^Res_|_48(_Light)?$", "", base)
            out.append(IconEntry(m, _category(parts[1], "Res_") + " resources", humanize(name), "resource"))
        elif top.startswith("Architecture-Group-Icons"):
            if base.endswith("_Dark"):
                continue
            name = re.sub(r"_\d+$", "", base)
            out.append(IconEntry(m, "Groups", humanize(name), "group"))
        elif top.startswith("Category-Icons") and "Arch-Category_64" in m:
            name = re.sub(r"^Arch-Category_|_64$", "", base)
            out.append(IconEntry(m, "Categories", humanize(name), "category"))
    return out


PROVIDER = ProviderSource(
    id="aws",
    title="Amazon Web Services",
    license_url="https://aws.amazon.com/architecture/icons/",
    license_note=(
        "AWS Architecture Icons are provided by Amazon Web Services for creating architecture "
        "diagrams. Read the terms on the page above before redistributing them."
    ),
    archives=[
        Archive(
            page_url="https://aws.amazon.com/architecture/icons/",
            link_pattern=r"https://d1\.awsstatic\.com/[^\"' ]*Icon-package_[^\"' ]+\.zip",
            fallback_url=(
                "https://d1.awsstatic.com/onedam/marketing-channels/website/public/shared/"
                "architecture-icon-release/Icon-package_07312026.5846e92413caa21490223536cc97f1269e44fa92.zip"
            ),
            select=select,
        )
    ],
)
