export interface ChinaAshareEndpointStateLike {
  id: string;
  state: string;
  sourceTimestamp?: string;
  recordCount?: number;
  totalCount?: number;
  truncated?: boolean;
  errorCode?: number;
}

export interface ChinaAshareEndpointCoverageSummary {
  total: number;
  available: number;
  partial: number;
  unavailable: number;
  unknown: number;
  covered: number;
  coveragePercent: number | null;
}

const ENDPOINT_LABELS: Record<string, string> = {
  limitUpPool: '涨停池',
  limitDownPool: '跌停池',
  limitBreakPool: '炸板池',
  limitUpLadder: '连板梯队',
  limitUpStatistics: '封板统计',
  hotStockList: '热股榜',
  abnormalMonitorList: '异动监控',
  specialIndexCatalog: '特色指数目录',
  industryIndexCatalog: '行业指数目录',
  conceptIndexCatalog: '概念指数目录',
  index883957Snapshot: '883957 指数行情',
};

export function getChinaAshareEndpointLabel(id: string): string {
  return ENDPOINT_LABELS[id] ?? id;
}

export function getChinaAshareEndpointStatusLabel(state: string): string {
  if (state === 'available') return '正常';
  if (state === 'partial') return '部分';
  if (state === 'unavailable') return '不可用';
  return '未知';
}

export function getChinaAshareEndpointStatusClass(state: string): string {
  if (state === 'available') return 'is-available';
  if (state === 'partial') return 'is-partial';
  if (state === 'unavailable') return 'is-unavailable';
  return 'is-unknown';
}

export function summarizeChinaAshareEndpointCoverage(
  states: readonly ChinaAshareEndpointStateLike[],
  declaredTotal = states.length,
): ChinaAshareEndpointCoverageSummary {
  const available = states.filter((item) => item.state === 'available').length;
  const partial = states.filter((item) => item.state === 'partial').length;
  const unavailable = states.filter((item) => item.state === 'unavailable').length;
  const total = Math.max(
    states.length,
    Number.isSafeInteger(declaredTotal) && declaredTotal >= 0 ? declaredTotal : 0,
  );
  const covered = available + partial;
  const unknown = Math.max(0, total - covered - unavailable);

  return {
    total,
    available,
    partial,
    unavailable,
    unknown,
    covered,
    coveragePercent: total > 0 ? Math.round((covered / total) * 100) : null,
  };
}

export function formatChinaAshareTimestamp(value?: string | null): string {
  if (!value) return '未知';
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '未知';

  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(timestamp));
}

export function describeChinaAshareEndpoint(
  endpoint: ChinaAshareEndpointStateLike,
): string {
  if (endpoint.state === 'unavailable') {
    return Number.isSafeInteger(endpoint.errorCode)
      ? `接口错误码 ${endpoint.errorCode}`
      : '接口暂不可用，未返回有效数据';
  }
  if (endpoint.truncated) return '仅取得部分样本，未覆盖全部记录';

  const recordCount = Number.isSafeInteger(endpoint.recordCount) ? endpoint.recordCount! : 0;
  if (Number.isSafeInteger(endpoint.totalCount) && endpoint.totalCount! >= 0) {
    return `返回 ${recordCount.toLocaleString('zh-CN')} / ${endpoint.totalCount!.toLocaleString('zh-CN')} 条`;
  }
  return `返回 ${recordCount.toLocaleString('zh-CN')} 条`;
}
