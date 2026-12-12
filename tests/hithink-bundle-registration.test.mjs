import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const bundle = readFileSync(new URL('../scripts/seed-bundle-market-backup.mjs', import.meta.url), 'utf8');
const registry = JSON.parse(
  readFileSync(new URL('../scripts/railway-services.json', import.meta.url), 'utf8'),
);

describe('Hithink Finance API bundle integration', () => {
  it('schedules the official Hithink China market seeder every two hours', () => {
    assert.match(
      bundle,
      /label: 'Hithink-China-Ashare',[^\n]*script: 'seed-hithink-china-market\.mjs'[^\n]*intervalMs: 120 \* MIN/,
    );
    assert.match(bundle, /canonicalKey: 'market:china-a-share:hithink:v1'/);
    assert.match(bundle, /requiredEnv: \['HITHINK_FINANCE_API_KEY', 'HITHINK_FINANCE_ENABLED'\]/);
  });

  it('tracks the complete Hithink seeder dependency closure in Railway watch paths', () => {
    const service = registry.find((entry) => entry.entry === 'scripts/seed-bundle-market-backup.mjs');
    assert.ok(service, 'market-backup bundle must be registered');
    for (const path of [
      'scripts/_hithink-china-market-normalizer.mjs',
      'scripts/_hithink-finance-api.mjs',
      'scripts/_tushare-industry-flows.mjs',
      'scripts/seed-hithink-china-market.mjs',
    ]) {
      assert.ok(service.watchPatterns.includes(path), `missing Railway watch path: ${path}`);
    }
  });

  it('keeps Hithink opt-in rather than making its paid account key a bundle-wide prerequisite', () => {
    const seeder = readFileSync(
      new URL('../scripts/seed-hithink-china-market.mjs', import.meta.url),
      'utf8',
    );
    assert.match(seeder, /HITHINK_FINANCE_ENABLED/);
    assert.match(seeder, /isHithinkFinanceConfigured\(\)/);
    const service = registry.find((entry) => entry.entry === 'scripts/seed-bundle-market-backup.mjs');
    assert.equal(service.requiredEnv.flat().includes('HITHINK_FINANCE_API_KEY'), false);
  });
});
