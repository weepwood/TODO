#!/bin/sh
# Explicit local research acceptance, does not launch production app or connect to cloud.
set -eu
cd "$(dirname "$0")/../.."
# A missing browser must fail this full acceptance, not silently skip coverage.
node --input-type=module -e "import {chromium,webkit} from 'playwright'; import {existsSync} from 'node:fs'; for (const b of [chromium,webkit]) if(!existsSync(b.executablePath())) throw Error('Required browser not installed: '+b.name())"
npm run typecheck
npm run check:contracts
npm test
node --import=tsx --test tests/data-architecture.test.ts tests/record-image.test.ts tests/record-order.test.ts research/data-architecture/*.test.mjs
sh research/data-architecture/check-postgres.sh
npm run build
