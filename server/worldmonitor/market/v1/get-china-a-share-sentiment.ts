import type {
  ServerContext,
  GetChinaAshareSentimentRequest,
  GetChinaAshareSentimentResponse,
} from '../../../../src/generated/server/worldmonitor/market/v1/service_server';
import { getCachedJson } from '../../../_shared/redis';
import { calculateChinaAshareIcePointSignals } from '../../../../src/services/china-a-share-ice-point-signal';

const SEED_CACHE_KEY = 'market:china-a-share:hithink:v1';

interface SeedPayload {
  sourceName?: string;
  fetchedAt?: string;
  marketDate?: string;
  sourceTimestamp?: string;
  coverage?: {
    available?: boolean;
    partial?: boolean;
    availableEndpointCount?: number;
    partialEndpointCount?: number;
    totalEndpointCount?: number;
  };
  endpoints?: Array<{
    id?: string;
    state?: string;
    sourceTimestamp?: string;
    recordCount?: number;
    totalCount?: number | null;
    truncated?: boolean;
    errorCode?: number | null;
    errorMessage?: string;
  }>;
  summary?: {
    limitUpPoolTotal?: number | null;
    limitDownPoolTotal?: number | null;
    limitBreakPoolTotal?: number | null;
    sealedStockCount?: number | null;
    openStockCount?: number | null;
    touchedLimitUpStockCount?: number | null;
    sealRate?: number | null;
    limitUpSampleCount?: number;
    limitUpReasons?: Array<{ reason?: string; count?: number }>;
    limitUpStocks?: Array<Record<string, unknown>>;
    hotStocks?: Array<Record<string, unknown>>;
    abnormalStocks?: Array<Record<string, unknown>>;
    ladderLevels?: Array<{ label?: string; count?: number }>;
    pageBoards?: Array<Record<string, unknown>>;
    exactBoards?: Array<Record<string, unknown>>;
    industryIndexCount?: number;
    conceptIndexCount?: number;
  };
  index883957?: {
    available?: boolean;
    status?: string;
    thscode?: string;
    name?: string;
    lastPrice?: number | null;
    changePct?: number | null;
  };
  capitalFlow?: {
    available?: boolean;
    note?: string;
    rows?: GetChinaAshareSentimentResponse['industryFlows'];
  };
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function emptyUnavailable(): GetChinaAshareSentimentResponse {
  return {
    available: false,
    partial: false,
    marketDate: '',
    updatedAt: '',
    sourceTimestamp: '',
    limitUpSampleCount: 0,
    limitUpReasons: [],
    limitUpStocks: [],
    hotStocks: [],
    abnormalStocks: [],
    ladderLevels: [],
    pageBoards: [],
    exactBoards: [],
    index883957Available: false,
    index883957Status: 'not-configured',
    index883957Code: '',
    index883957Name: '',
    availableEndpointCount: 0,
    partialEndpointCount: 0,
    totalEndpointCount: 0,
    endpointStates: [],
    industryIndexCount: 0,
    conceptIndexCount: 0,
    capitalFlowAvailable: false,
    industryFlows: [],
    capitalFlowNote: 'External Hithink API does not expose main-force capital-flow endpoints.',
    sourceName: 'Hithink Finance API',
  };
}

export function verifiedIcePoint(history: unknown, date: string, close: number): GetChinaAshareSentimentResponse['icePoint'] {
  if (!Array.isArray(history) || !date || !Number.isFinite(close) || close <= 0
    || history[history.length - 1]?.sessionDate !== date || history[history.length - 1]?.indexClose !== close) return;
  try {
    for (const row of history) {
      const observed = new Date(Date.parse(row.observedAt) + 8 * 3600_000);
      if (observed.toISOString().slice(0, 10) !== row.sessionDate || observed.getUTCHours() < 15
        || Date.parse(row.fetchedAt) > Date.now() + 300_000 || row.sourceId !== history[0].sourceId) return;
    }
    const last = calculateChinaAshareIcePointSignals(history)[history.length - 1];
    if (!last || last.status === 'invalid-data') return;
    const { status, extremeIcePoint, breadthReversal, indexStrength, suppressedByCooldown, signal } = last;
    return { status, extremeIcePoint, breadthReversal, indexStrength, suppressedByCooldown, signal };
  } catch {
    return undefined;
  }
}

export async function getChinaAshareSentiment(
  _ctx: ServerContext,
  _req: GetChinaAshareSentimentRequest,
): Promise<GetChinaAshareSentimentResponse> {
  try {
    const raw = await getCachedJson(SEED_CACHE_KEY, true) as SeedPayload | null;
    if (!raw?.coverage || !raw.summary) return emptyUnavailable();
    const history = raw.index883957?.available && raw.marketDate
      ? await getCachedJson('market:china-a-share:883957:verified:v1', true).catch(() => null)
      : null;
    const flows = raw.capitalFlow?.available && Array.isArray(raw.capitalFlow.rows)
      ? raw.capitalFlow.rows.filter((row) => typeof row?.industry === 'string'
        && Number.isFinite(row.netAmountYi) && Number.isFinite(row.changePct))
      : [];

    return {
      available: raw.coverage.available === true,
      partial: raw.coverage.partial === true,
      marketDate: text(raw.marketDate),
      updatedAt: text(raw.fetchedAt),
      sourceTimestamp: text(raw.sourceTimestamp),
      limitUpPoolTotal: optionalNumber(raw.summary.limitUpPoolTotal),
      limitDownPoolTotal: optionalNumber(raw.summary.limitDownPoolTotal),
      limitBreakPoolTotal: optionalNumber(raw.summary.limitBreakPoolTotal),
      sealedStockCount: optionalNumber(raw.summary.sealedStockCount),
      openStockCount: optionalNumber(raw.summary.openStockCount),
      touchedLimitUpStockCount: optionalNumber(raw.summary.touchedLimitUpStockCount),
      sealRate: optionalNumber(raw.summary.sealRate),
      limitUpSampleCount: optionalNumber(raw.summary.limitUpSampleCount) ?? 0,
      limitUpReasons: (raw.summary.limitUpReasons ?? []).map((item) => ({
        reason: text(item.reason),
        count: optionalNumber(item.count) ?? 0,
      })),
      limitUpStocks: (raw.summary.limitUpStocks ?? []).map((item) => ({
        thscode: text(item.thscode),
        ticker: text(item.ticker),
        name: text(item.name),
        continueDayCount: optionalNumber(item.continueDayCount),
        continueDayText: text(item.continueDayText),
        limitUpReason: text(item.limitUpReason),
        sealMoney: optionalNumber(item.sealMoney),
        limitUpTime: text(item.limitUpTime),
      })),
      hotStocks: (raw.summary.hotStocks ?? []).map((item) => ({
        thscode: text(item.thscode),
        ticker: text(item.ticker),
        name: text(item.name),
        rank: optionalNumber(item.rank),
        heat: text(item.heat),
        rankChange: optionalNumber(item.rankChange),
        rankTrend: text(item.rankTrend),
      })),
      abnormalStocks: (raw.summary.abnormalStocks ?? []).map((item) => ({
        thscode: text(item.thscode),
        name: text(item.name),
        monitorType: optionalNumber(item.monitorType),
        monitorLabel: text(item.monitorLabel),
        startDate: text(item.startDate),
        endDate: text(item.endDate),
      })),
      ladderLevels: (raw.summary.ladderLevels ?? []).map((item) => ({
        label: text(item.label),
        count: optionalNumber(item.count) ?? 0,
      })),
      pageBoards: (raw.summary.pageBoards ?? []).map((item) => ({
        boardLevel: text(item.boardLevel),
        stockCount: optionalNumber(item.stockCount),
        promotionRate: optionalNumber(item.promotionRate),
      })),
      exactBoards: (raw.summary.exactBoards ?? []).map((item) => ({
        boardNum: optionalNumber(item.boardNum),
        stockCount: optionalNumber(item.stockCount),
      })),
      index883957Available: raw.index883957?.available === true,
      index883957Status: text(raw.index883957?.status) || 'not-checked',
      index883957Code: text(raw.index883957?.thscode),
      index883957Name: text(raw.index883957?.name),
      index883957Price: optionalNumber(raw.index883957?.lastPrice),
      index883957ChangePct: optionalNumber(raw.index883957?.changePct),
      availableEndpointCount: optionalNumber(raw.coverage.availableEndpointCount) ?? 0,
      partialEndpointCount: optionalNumber(raw.coverage.partialEndpointCount) ?? 0,
      totalEndpointCount: optionalNumber(raw.coverage.totalEndpointCount) ?? 0,
      endpointStates: (raw.endpoints ?? []).map((item) => ({
        id: text(item.id),
        state: text(item.state),
        sourceTimestamp: text(item.sourceTimestamp),
        recordCount: optionalNumber(item.recordCount) ?? 0,
        totalCount: optionalNumber(item.totalCount),
        truncated: item.truncated === true,
        errorCode: optionalNumber(item.errorCode),
        errorMessage: text(item.errorMessage),
      })),
      industryIndexCount: optionalNumber(raw.summary.industryIndexCount) ?? 0,
      conceptIndexCount: optionalNumber(raw.summary.conceptIndexCount) ?? 0,
      icePoint: verifiedIcePoint(history, text(raw.marketDate), raw.index883957?.lastPrice ?? 0),
      industryFlows: flows,
      capitalFlowAvailable: flows.length > 0,
      capitalFlowNote: text(raw.capitalFlow?.note),
      sourceName: text(raw.sourceName) || 'Hithink Finance API',
    };
  } catch {
    return emptyUnavailable();
  }
}
