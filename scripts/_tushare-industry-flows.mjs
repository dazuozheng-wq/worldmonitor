export async function fetchIndustryFlows(marketDate, token, fetchImpl = fetch) {
  const tradeDate = marketDate.replaceAll('-', '');
  const fields = ['trade_date', 'ts_code', 'industry', 'pct_change', 'net_amount'];
  const response = await fetchImpl('https://api.tushare.pro', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'WorldMonitor/1.0' },
    body: JSON.stringify({
      api_name: 'moneyflow_ind_ths', token, params: { trade_date: tradeDate }, fields: fields.join(','),
    }),
  });
  if (!response.ok) throw new Error('Industry flow request failed');
  const { code, data } = await response.json();
  if (code !== 0 || !Array.isArray(data?.items) || !data.items.length || !Array.isArray(data.fields)
    || !fields.every((key) => data.fields.includes(key))) throw new Error('Industry flows unavailable');
  const indexes = fields.map((key) => data.fields.indexOf(key));
  const seen = new Set();
  return data.items.map((row) => {
    const [date, id, industry, changePct, netAmountYi] = indexes.map((index) => row[index]);
    if (date !== tradeDate || typeof id !== 'string' || !id || seen.has(id)
      || typeof industry !== 'string' || !industry.trim()
      || !Number.isFinite(changePct) || !Number.isFinite(netAmountYi)) throw new Error('Invalid industry flow');
    seen.add(id);
    return { industry, changePct, netAmountYi };
  }).sort((a, b) => b.netAmountYi - a.netAmountYi);
}
