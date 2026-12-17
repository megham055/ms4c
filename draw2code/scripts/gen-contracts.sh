#!/usr/bin/env bash
# Regenerates TS and Python contracts from packages/schemas. CI fails if the output differs from what is committed.
set -euo pipefail
npx json-schema-to-typescript -i packages/schemas -o packages/contracts-ts/src
uv run datamodel-codegen --input packages/schemas --input-file-type jsonschema --output packages/contracts-py/src/draw2code_contracts
