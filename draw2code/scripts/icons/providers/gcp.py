"""Google Cloud icons (https://cloud.google.com/icons)."""
from __future__ import annotations

import posixpath
from typing import Iterable

from .common import Archive, IconEntry, ProviderSource, is_junk, title_words

# The product icon set has no categories, so assign one by keyword (first match wins).
PRODUCT_CATEGORIES: list[tuple[str, tuple[str, ...]]] = [
    ("AI and Machine Learning", ("ai", "ml", "vertex", "automl", "vision", "speech", "translat", "natural_language",
                                  "dialogflow", "tpu", "recommend", "document_ai", "contact_center", "video_intelligence")),
    ("Databases", ("sql", "spanner", "bigtable", "firestore", "datastore", "memorystore", "alloydb", "database")),
    ("Data Analytics", ("bigquery", "dataflow", "dataproc", "pubsub", "pub_sub", "composer", "datafusion", "data_fusion",
                        "dataprep", "datalab", "looker", "data_catalog", "dataplex", "analytics", "datastream")),
    ("Storage", ("storage", "local_ssd", "filestore", "persistent_disk", "hyperdisk", "transfer", "backup")),
    ("Networking", ("network", "vpc", "virtual_private_cloud", "connectivity", "routes", "ip_addresses", "dns", "load_balanc", "cdn", "nat", "interconnect", "vpn", "router", "armor",
                    "private_service", "service_directory", "traffic", "ids", "firewall")),
    ("Containers", ("kubernetes", "gke", "container", "artifact_registry", "anthos", "binary_authorization")),
    ("Compute", ("compute", "gce", "os_", "game_servers", "app_engine", "functions", "run", "batch", "bare_metal", "vmware", "gpu", "workstations")),
    ("Security and Identity", ("iam", "identity", "security", "key", "kms", "secret", "certificate", "beyondcorp",
                               "risk", "scanner", "access", "assured", "chronicle", "workload_identity", "policy")),
    ("Operations and Management", ("logging", "monitoring", "trace", "debugger", "profiler", "error", "deploy",
                                   "build", "source", "scheduler", "tasks", "workflows", "billing", "console",
                                   "deployment", "operations", "launcher", "shell", "api", "apigee", "endpoints")),
]


def _product_category(key: str) -> str:
    k = key.lower()
    for category, needles in PRODUCT_CATEGORIES:
        if any(n in k for n in needles):
            return category
    return "Other products"


def _name_from_svg_dir(parts: list[str]) -> str:
    # "Unique Icons/BigQuery/SVG/BigQuery-512-color.svg" -> "BigQuery"
    return parts[-3] if len(parts) >= 3 else posixpath.splitext(parts[-1])[0]


def select_core(members: Iterable[str]) -> list[IconEntry]:
    return [IconEntry(m, "Core products", _name_from_svg_dir(m.split("/")), "product")
            for m in members if not is_junk(m) and m.lower().endswith(".svg")]


def select_categories(members: Iterable[str]) -> list[IconEntry]:
    return [IconEntry(m, "Categories", _name_from_svg_dir(m.split("/")).replace(" _ ", " and "), "category")
            for m in members if not is_junk(m) and m.lower().endswith(".svg")]


def select_products(members: Iterable[str]) -> list[IconEntry]:
    out: list[IconEntry] = []
    for m in members:
        if is_junk(m) or not m.lower().endswith(".svg"):
            continue
        key = posixpath.splitext(m.split("/")[-1])[0]
        name = title_words(key)
        out.append(IconEntry(m, _product_category(key), name, "service"))
    return out


PROVIDER = ProviderSource(
    id="gcp",
    title="Google Cloud",
    license_url="https://cloud.google.com/icons",
    license_note=(
        "Google Cloud icons are provided by Google for architecture diagrams. Read the usage "
        "guidelines on the page above before redistributing them."
    ),
    archives=[
        Archive(
            page_url="https://cloud.google.com/icons",
            link_pattern=r"https://services\.google\.com/fh/files/misc/core-products-icons\.zip",
            fallback_url="https://services.google.com/fh/files/misc/core-products-icons.zip",
            select=select_core,
        ),
        Archive(
            page_url="https://cloud.google.com/icons",
            link_pattern=r"https://services\.google\.com/fh/files/misc/category-icons\.zip",
            fallback_url="https://services.google.com/fh/files/misc/category-icons.zip",
            select=select_categories,
        ),
        Archive(
            page_url="https://cloud.google.com/icons",
            link_pattern=r"https://services\.google\.com/fh/files/misc/google-cloud-legacy-icons\.zip",
            fallback_url="https://services.google.com/fh/files/misc/google-cloud-legacy-icons.zip",
            select=select_products,
        ),
    ],
)
