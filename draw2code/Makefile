dev:  ## start local infra
	docker compose up -d
contracts:  ## regenerate TS + Python contracts
	bash scripts/gen-contracts.sh
test:
	pnpm -r test && uv run pytest
icons:  ## download AWS, Azure and Google Cloud icon sets into apps/studio/public/icons
	python3 scripts/icons/fetch_icons.py --out apps/studio/public/icons
studio:  ## run the Studio canvas standalone
	cd apps/studio && pnpm dev
