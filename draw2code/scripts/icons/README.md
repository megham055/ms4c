# scripts/icons

Downloads the official architecture icon sets into one directory per provider:

```bash
python3 scripts/icons/fetch_icons.py --out apps/studio/public/icons            # all providers
python3 scripts/icons/fetch_icons.py --out apps/studio/public/icons --provider aws
```

| Provider | Source page | What is kept |
| --- | --- | --- |
| AWS (`providers/aws.py`) | https://aws.amazon.com/architecture/icons/ | service icons (64 px), resource icons (light), group icons, category icons |
| Azure (`providers/azure.py`) | https://learn.microsoft.com/azure/architecture/icons/ | all service icons, by Microsoft's categories |
| Google Cloud (`providers/gcp.py`) | https://cloud.google.com/icons | core product, category, and product icons (product icons get a category by keyword) |

The script finds the current archive link on each official page and falls back
to a pinned URL. It uses only the Python standard library, strips scripts and
event handlers from the SVGs, and writes `manifest.json` plus a `NOTICE.md` with
the source and terms link into each provider folder. Archives are cached in
`~/.cache/draw2code-icons` (`--cache` to change).

The icons stay git-ignored: each vendor's terms govern their use and
redistribution, so every developer downloads them from the source.
