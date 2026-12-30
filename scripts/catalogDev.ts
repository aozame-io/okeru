/** カタログを 1 つ開く: `mise run catalog -- react`。直すと、すぐに変わる */
import { join } from 'node:path';

const [name = 'hono', ...args] = process.argv.slice(2);
await Bun.$`bun install --frozen-lockfile`.cwd('examples').quiet();
await Bun.$`bunx --bun soroe dev ${args}`.cwd(join('examples/catalog', name));
