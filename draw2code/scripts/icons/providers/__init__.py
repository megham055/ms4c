"""Per-provider icon sources. Each module exposes a PROVIDER: ProviderSource."""
from . import aws, azure, gcp

PROVIDERS = {p.PROVIDER.id: p.PROVIDER for p in (aws, azure, gcp)}
