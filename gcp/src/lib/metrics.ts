/*Copyright 2026 Google LLC

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

      http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
*/

export type GrowthMetricKey =
  | 'yoy'
  | 'mom'
  | 'latest_vs_avg'
  | 'latest_vs_max'
  | 'three_months_vs_avg';

export interface GrowthMetrics {
  yoy: number | null;
  mom: number | null;
  latest_vs_avg: number | null;
  latest_vs_max: number | null;
  three_months_vs_avg: number | null;
  isNew: boolean;
  isNewByMetric: Record<GrowthMetricKey, boolean>;
}

export type KeywordGrowthRow = [string, number | null, boolean];

export interface FormatGrowthOptions {
  signed?: boolean;
  emptyLabel?: string;
}

const GROWTH_METRIC_KEYS: ReadonlySet<string> = new Set<GrowthMetricKey>([
  'yoy',
  'mom',
  'latest_vs_avg',
  'latest_vs_max',
  'three_months_vs_avg',
]);

export const isGrowthMetricKey = (key: string): key is GrowthMetricKey =>
  GROWTH_METRIC_KEYS.has(key);

const toValidVolume = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const validVolumes = (values: readonly unknown[]): number[] =>
  values.filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v),
  );

const average = (values: number[]): number | undefined =>
  values.length > 0
    ? values.reduce((acc, v) => acc + v, 0) / values.length
    : undefined;

const computeGrowthRate = (
  current: number | undefined,
  baseline: number | undefined,
): {value: number | null; isNew: boolean} => {
  if (current === undefined || baseline === undefined) {
    return {value: null, isNew: false};
  }
  if (baseline === 0) {
    return {value: null, isNew: current > 0};
  }
  return {value: (current - baseline) / baseline, isNew: false};
};

/**
 * Parses monthly search volume entries into numeric volumes, preserving missing
 * values as `NaN` so they are never conflated with a `0` baseline.
 */
export const parseMonthlySearchVolumes = (
  monthlySearchVolumes:
    | ReadonlyArray<{monthlySearches?: number | string | null}>
    | null
    | undefined,
): number[] => {
  if (!Array.isArray(monthlySearchVolumes)) {
    return [];
  }
  return monthlySearchVolumes.map(item => {
    const raw = item?.monthlySearches;
    if (raw === null || raw === undefined || raw === '') {
      return NaN;
    }
    return Number(raw);
  });
};

/**
 * Calculates growth metrics for a chronologically ordered search volume series
 * (oldest to newest).
 *
 * Returns `null` for any metric whose denominator (baseline) is 0 or missing,
 * and flags `isNew` / `isNewByMetric` when baseline === 0 and the current
 * period volume is > 0.
 */
export const calculateGrowthMetrics = (
  searchVolumes: readonly number[],
): GrowthMetrics => {
  const volumes = Array.isArray(searchVolumes) ? searchVolumes : [];
  const len = volumes.length;

  const latest = len >= 1 ? toValidVolume(volumes[len - 1]) : undefined;
  const prevMonth = len >= 2 ? toValidVolume(volumes[len - 2]) : undefined;
  const prevYear = len >= 13 ? toValidVolume(volumes[len - 13]) : undefined;

  const yoyResult = computeGrowthRate(latest, prevYear);
  const momResult = computeGrowthRate(latest, prevMonth);

  const avg = average(validVolumes(volumes));
  const latestVsAvgResult = computeGrowthRate(latest, avg);

  const historyWithoutLatest = validVolumes(volumes.slice(0, -1));
  const max =
    historyWithoutLatest.length > 0
      ? Math.max(...historyWithoutLatest)
      : undefined;
  const latestVsMaxResult = computeGrowthRate(latest, max);

  const avgLast3 = average(validVolumes(volumes.slice(-3)));
  const avgPrev = average(validVolumes(volumes.slice(-24, -3)));
  const threeMonthsVsAvgResult = computeGrowthRate(avgLast3, avgPrev);

  const isNewByMetric: Record<GrowthMetricKey, boolean> = {
    yoy: yoyResult.isNew,
    mom: momResult.isNew,
    latest_vs_avg: latestVsAvgResult.isNew,
    latest_vs_max: latestVsMaxResult.isNew,
    three_months_vs_avg: threeMonthsVsAvgResult.isNew,
  };

  return {
    yoy: yoyResult.value,
    mom: momResult.value,
    latest_vs_avg: latestVsAvgResult.value,
    latest_vs_max: latestVsMaxResult.value,
    three_months_vs_avg: threeMonthsVsAvgResult.value,
    isNew: Object.values(isNewByMetric).some(Boolean),
    isNewByMetric,
  };
};

/**
 * Compares two growth values for sorting.
 * - `isNew` entries (baseline = 0, current > 0) rank as +Infinity so breakout
 *   terms sort to the top in descending order.
 * - Undefined/missing entries (`value == null && !isNew`) always sort last.
 */
export const compareGrowthValues = (
  aValue: number | null | undefined,
  aIsNew: boolean,
  bValue: number | null | undefined,
  bIsNew: boolean,
  direction: 'ascending' | 'descending' = 'descending',
): number => {
  const aRank = aIsNew ? Infinity : aValue;
  const bRank = bIsNew ? Infinity : bValue;

  const aMissing = aRank === null || aRank === undefined || Number.isNaN(aRank);
  const bMissing = bRank === null || bRank === undefined || Number.isNaN(bRank);

  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;

  if (aRank < bRank) return direction === 'ascending' ? -1 : 1;
  if (aRank > bRank) return direction === 'ascending' ? 1 : -1;
  return 0;
};

/**
 * Formats a growth metric for display in UI or prompts.
 * Shows "New" when `isNew` is true, `emptyLabel` when growth is undefined,
 * and a rounded percentage otherwise.
 */
export const formatGrowthMetric = (
  value: number | null | undefined,
  isNew = false,
  options: FormatGrowthOptions = {},
): string => {
  const {signed = false, emptyLabel = 'N/A'} = options;
  if (isNew) {
    return 'New';
  }
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return emptyLabel;
  }
  const prefix = signed && value > 0 ? '+' : '';
  return `${prefix}${(value * 100).toFixed(0)}%`;
};

/**
 * Extracts `{value, isNew}` for a given metric key from an idea or cluster
 * record, safely handling both current objects and legacy cached entries.
 */
export const getGrowthMetricValue = (
  item: Record<string, unknown> | null | undefined,
  metricId: string,
): {value: number | null; isNew: boolean} => {
  if (!item) {
    return {value: null, isNew: false};
  }

  let rawValue: unknown;
  if (metricId === 'yoy') {
    rawValue =
      item.growthYoY !== undefined ? item.growthYoY : item.yearOverYearGrowth;
  } else if (metricId === 'mom') {
    rawValue = item.growthMoM;
  } else if (metricId === 'latest_vs_avg') {
    rawValue = item.growthLatestVsAvg;
  } else if (metricId === 'latest_vs_max') {
    rawValue = item.growthLatestVsMax;
  } else if (metricId === 'three_months_vs_avg') {
    rawValue = item.growthThreeMonthsVsAvg;
  }

  const isNewMap = item.isNewByMetric as
    | Partial<Record<GrowthMetricKey, boolean>>
    | undefined;
  const isNew = Boolean(isGrowthMetricKey(metricId) && isNewMap?.[metricId]);
  const value =
    typeof rawValue === 'number' && Number.isFinite(rawValue) ? rawValue : null;

  return {value, isNew};
};

/**
 * Calculates the selected growth metric for each keyword idea.
 *
 * Returns rows sorted descending by growth, with "New" first and missing
 * entries last (does not preserve input order, so callers should not re-sort
 * or rely on input order).
 *
 * @param ideas - Record mapping keyword text to search volume histories.
 * @param growthMetric - Growth metric key to extract (default: `'three_months_vs_avg'`).
 * @returns Rows of `[keyword, growth, isNew]` sorted descending (`New` first, missing last).
 */
export const calculateKeywordGrowth = (
  ideas: Record<string, number[]>,
  growthMetric = 'three_months_vs_avg',
): KeywordGrowthRow[] => {
  const validKey = isGrowthMetricKey(growthMetric) ? growthMetric : null;
  return Object.entries(ideas)
    .map(([idea, searchVolume]): KeywordGrowthRow => {
      const history = searchVolume as number[];
      const metrics = calculateGrowthMetrics(history);
      if (!validKey) {
        return [idea, null, false];
      }
      return [idea, metrics[validKey], metrics.isNewByMetric[validKey]];
    })
    .sort((a, b) => compareGrowthValues(a[1], a[2], b[1], b[2], 'descending'));
};
