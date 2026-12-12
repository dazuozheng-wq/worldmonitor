import assert from 'node:assert/strict';
import { it } from 'node:test';
import { fetchIndustryFlows } from '../scripts/_tushare-industry-flows.mjs';

const fields = ['ts_code', 'industry', 'trade_date', 'net_amount', 'pct_change'];
const row = ['A', '零售', '20261211', 1.5, 2];
const read = (items, code = 0) => fetchIndustryFlows('2026-12-11', 'fixture', async (url, options) => {
  assert.equal(url, 'https://api.tushare.pro');
  assert.equal(options.redirect, 'error');
  assert.equal(JSON.parse(options.body).params.trade_date, '20261211');
  return Response.json({ code, data: { fields, items } });
});

it('maps reordered Tushare fields and preserves signed amounts in 亿元', async () => {
  const rows = await read([['B', '银行', '20261211', -2, -1], row]);
  assert.deepEqual(rows.map((item) => item.netAmountYi), [1.5, -2]);
});

it('rejects missing permission, mixed dates, missing values and duplicates', async () => {
  await assert.rejects(read([row], 2002));
  await assert.rejects(read([row, row]));
  await assert.rejects(read([['B', '银行', '20261210', 1, 1]]));
  await assert.rejects(read([['B', '银行', '20261211', null, 1]]));
});
