/**
 * Copyright 2025 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *       http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
  calculateGrowthMetrics,
  calculateKeywordGrowth,
  compareGrowthValues,
  formatGrowthMetric,
  getGrowthMetricValue,
  parseMonthlySearchVolumes,
} from '../gcp/src/lib/metrics';
import { getInsightsPrompt as getCloudRunInsightsPrompt } from '../gcp/src/lib/prompt-templates';
import {
  calculateGrowthMetrics as appsScriptCalculateGrowthMetrics,
  calculateKeywordGrowth as appsScriptCalculateKeywordGrowth,
  getSearchVolumeRow,
  getYoYGrowth,
} from '../src/main';
import { getInsightsPrompt as getAppsScriptInsightsPrompt } from '../src/prompt';

describe('shared metrics module parity', () => {
  it('re-exports the exact shared functions from src/main.ts', () => {
    expect(appsScriptCalculateGrowthMetrics).toBe(calculateGrowthMetrics);
    expect(appsScriptCalculateKeywordGrowth).toBe(calculateKeywordGrowth);
  });
});

describe('calculateGrowthMetrics', () => {
  it('flags breakout 0 -> 5000 keywords as isNew with null growth rates', () => {
    const history = [...new Array(23).fill(0), 5000];
    const metrics = calculateGrowthMetrics(history);

    expect(metrics.yoy).toBeNull();
    expect(metrics.mom).toBeNull();
    expect(metrics.latest_vs_max).toBeNull();
    expect(metrics.three_months_vs_avg).toBeNull();
    expect(metrics.latest_vs_avg).toBeCloseTo(23);
    expect(metrics.isNew).toBe(true);
    expect(metrics.isNewByMetric).toEqual({
      yoy: true,
      mom: true,
      latest_vs_avg: false,
      latest_vs_max: true,
      three_months_vs_avg: true,
    });
  });

  it('tracks isNew per metric when a keyword launched 3 months ago', () => {
    const history = [...new Array(21).fill(0), 1000, 2000, 5000];
    const metrics = calculateGrowthMetrics(history);

    expect(metrics.yoy).toBeNull();
    expect(metrics.three_months_vs_avg).toBeNull();
    expect(metrics.mom).toBeCloseTo(1.5);
    expect(metrics.latest_vs_max).toBeCloseTo(1.5);
    expect(metrics.latest_vs_avg).toBeCloseTo(14);
    expect(metrics.isNew).toBe(true);
    expect(metrics.isNewByMetric).toEqual({
      yoy: true,
      mom: false,
      latest_vs_avg: false,
      latest_vs_max: false,
      three_months_vs_avg: true,
    });
  });

  it('returns null and isNew=false for zero-to-zero histories', () => {
    const allZero = new Array(24).fill(0);
    const metrics = calculateGrowthMetrics(allZero);

    expect(metrics).toEqual({
      yoy: null,
      mom: null,
      latest_vs_avg: null,
      latest_vs_max: null,
      three_months_vs_avg: null,
      isNew: false,
      isNewByMetric: {
        yoy: false,
        mom: false,
        latest_vs_avg: false,
        latest_vs_max: false,
        three_months_vs_avg: false,
      },
    });
  });

  it('distinguishes discontinued (0 -> 0 MoM) from breakout keywords', () => {
    const history = [...new Array(22).fill(500), 0, 0];
    const metrics = calculateGrowthMetrics(history);

    expect(metrics.yoy).toBeCloseTo(-1);
    expect(metrics.mom).toBeNull();
    expect(metrics.latest_vs_max).toBeCloseTo(-1);
    expect(metrics.latest_vs_avg).toBeCloseTo(-1);
    expect(metrics.three_months_vs_avg).toBeCloseTo((500 / 3 - 500) / 500);
    expect(metrics.isNew).toBe(false);
    expect(metrics.isNewByMetric.mom).toBe(false);
  });

  it('handles empty input without coercing missing entries to 0', () => {
    expect(calculateGrowthMetrics([])).toEqual({
      yoy: null,
      mom: null,
      latest_vs_avg: null,
      latest_vs_max: null,
      three_months_vs_avg: null,
      isNew: false,
      isNewByMetric: {
        yoy: false,
        mom: false,
        latest_vs_avg: false,
        latest_vs_max: false,
        three_months_vs_avg: false,
      },
    });
  });

  it('handles single-element histories explicitly', () => {
    const singlePositive = calculateGrowthMetrics([5000]);
    expect(singlePositive.yoy).toBeNull();
    expect(singlePositive.mom).toBeNull();
    expect(singlePositive.latest_vs_max).toBeNull();
    expect(singlePositive.three_months_vs_avg).toBeNull();
    expect(singlePositive.latest_vs_avg).toBe(0);
    expect(singlePositive.isNew).toBe(false);

    const singleZero = calculateGrowthMetrics([0]);
    expect(singleZero.latest_vs_avg).toBeNull();
    expect(singleZero.isNew).toBe(false);
  });

  it('handles short histories without fabricating missing YoY or prior baselines', () => {
    const twoMonthBreakout = calculateGrowthMetrics([0, 5000]);
    expect(twoMonthBreakout.yoy).toBeNull();
    expect(twoMonthBreakout.isNewByMetric.yoy).toBe(false);
    expect(twoMonthBreakout.mom).toBeNull();
    expect(twoMonthBreakout.isNewByMetric.mom).toBe(true);
    expect(twoMonthBreakout.latest_vs_max).toBeNull();
    expect(twoMonthBreakout.isNewByMetric.latest_vs_max).toBe(true);
    expect(twoMonthBreakout.three_months_vs_avg).toBeNull();
    expect(twoMonthBreakout.isNewByMetric.three_months_vs_avg).toBe(false);
    expect(twoMonthBreakout.latest_vs_avg).toBeCloseTo(1);
    expect(twoMonthBreakout.isNew).toBe(true);

    const sixMonthGrowth = calculateGrowthMetrics([
      100, 200, 300, 400, 500, 600,
    ]);
    expect(sixMonthGrowth.yoy).toBeNull();
    expect(sixMonthGrowth.mom).toBeCloseTo(0.2);
    expect(sixMonthGrowth.latest_vs_max).toBeCloseTo(0.2);
    expect(sixMonthGrowth.latest_vs_avg).toBeCloseTo((600 - 350) / 350);
    expect(sixMonthGrowth.three_months_vs_avg).toBeCloseTo((500 - 200) / 200);
    expect(sixMonthGrowth.isNew).toBe(false);
  });

  it('preserves missing/NaN entries via parseMonthlySearchVolumes instead of turning them into 0', () => {
    const parsed = parseMonthlySearchVolumes([
      { monthlySearches: null },
      { monthlySearches: undefined },
      { monthlySearches: '' },
      { monthlySearches: '5000' },
    ]);
    expect(Number.isNaN(parsed[0])).toBe(true);
    expect(Number.isNaN(parsed[1])).toBe(true);
    expect(Number.isNaN(parsed[2])).toBe(true);
    expect(parsed[3]).toBe(5000);

    const metrics = calculateGrowthMetrics(parsed);
    expect(metrics.mom).toBeNull();
    expect(metrics.latest_vs_max).toBeNull();
    expect(metrics.three_months_vs_avg).toBeNull();
    expect(metrics.latest_vs_avg).toBe(0);
    expect(metrics.isNew).toBe(false);
  });

  it('preserves exact behavior for flat, positive, and negative non-zero baselines', () => {
    const flat = calculateGrowthMetrics(new Array(24).fill(1000));
    expect(flat.yoy).toBe(0);
    expect(flat.mom).toBe(0);
    expect(flat.latest_vs_avg).toBe(0);
    expect(flat.latest_vs_max).toBe(0);
    expect(flat.three_months_vs_avg).toBe(0);
    expect(flat.isNew).toBe(false);

    const growing = [...new Array(22).fill(1000), 1500, 3000];
    const growMetrics = calculateGrowthMetrics(growing);
    expect(growMetrics.yoy).toBeCloseTo(2);
    expect(growMetrics.mom).toBeCloseTo(1);
    expect(growMetrics.latest_vs_max).toBeCloseTo(1);
    expect(growMetrics.isNew).toBe(false);

    const declining = [...new Array(22).fill(1000), 1000, 500];
    const declineMetrics = calculateGrowthMetrics(declining);
    expect(declineMetrics.yoy).toBeCloseTo(-0.5);
    expect(declineMetrics.mom).toBeCloseTo(-0.5);
    expect(declineMetrics.latest_vs_max).toBeCloseTo(-0.5);
    expect(declineMetrics.isNew).toBe(false);
  });
});

describe('getSearchVolumeRow and getYoYGrowth (src/main.ts)', () => {
  const makeIdea = (volumes: (number | null | undefined)[]) => ({
    keywordIdeaMetrics: {
      monthlySearchVolumes: volumes.map(monthlySearches => ({
        monthlySearches,
      })),
    },
  });

  it('labels zero-baseline breakouts as "New" instead of returning Infinity', () => {
    const volumes = [...new Array(23).fill(0), 5000];
    const row = getSearchVolumeRow(makeIdea(volumes));

    expect(row[0]).toBe('New');
    expect(row[1]).toBe('New');
    expect(row.slice(2)).toEqual(volumes);
    expect(getYoYGrowth(volumes)).toBeNull();
  });

  it('returns null (blank Sheet cell) for zero-to-zero and short histories instead of NaN', () => {
    expect(getSearchVolumeRow(makeIdea([0, 0])).slice(0, 2)).toEqual([
      null,
      null,
    ]);
    expect(getSearchVolumeRow(makeIdea([100, 150])).slice(0, 2)).toEqual([
      0.5,
      null,
    ]);
    expect(getSearchVolumeRow(makeIdea([0, 150])).slice(0, 2)).toEqual([
      'New',
      null,
    ]);
    expect(getYoYGrowth([100, 150])).toBeNull();
    expect(getYoYGrowth([])).toBeNull();
  });

  it('computes exact ratios for non-zero baselines', () => {
    const volumes = [
      ...new Array(11).fill(100),
      1000,
      ...new Array(10).fill(500),
      2000,
      2500,
    ];
    const row = getSearchVolumeRow(makeIdea(volumes));
    expect(row[0]).toBeCloseTo(0.25);
    expect(row[1]).toBeCloseTo(1.5);
    expect(getYoYGrowth(volumes)).toBeCloseTo(1.5);
  });
});

describe('sorting, formatting, and Gemini prompts', () => {
  it('ranks New above positive, flat, negative, and missing in descending order', () => {
    const items = [
      { name: 'missing', value: null, isNew: false },
      { name: 'declining', value: -0.5, isNew: false },
      { name: 'flat', value: 0, isNew: false },
      { name: 'growing', value: 2.5, isNew: false },
      { name: 'breakout', value: null, isNew: true },
    ];

    const desc = [...items].sort((a, b) =>
      compareGrowthValues(a.value, a.isNew, b.value, b.isNew, 'descending')
    );
    expect(desc.map(i => i.name)).toEqual([
      'breakout',
      'growing',
      'flat',
      'declining',
      'missing',
    ]);

    const asc = [...items].sort((a, b) =>
      compareGrowthValues(a.value, a.isNew, b.value, b.isNew, 'ascending')
    );
    expect(asc.map(i => i.name)).toEqual([
      'declining',
      'flat',
      'growing',
      'breakout',
      'missing',
    ]);

    expect(compareGrowthValues(null, false, null, false, 'descending')).toBe(0);
  });

  it('sorts calculateKeywordGrowth descending with New keywords first', () => {
    const ideas: Record<string, number[]> = {
      'flat keyword': new Array(24).fill(1000),
      'declining keyword': [...new Array(23).fill(1000), 500],
      'breakout keyword': [...new Array(23).fill(0), 5000],
      'growing keyword': [...new Array(23).fill(1000), 2500],
      'zero keyword': new Array(24).fill(0),
    };

    const rows = calculateKeywordGrowth(ideas, 'yoy');
    expect(rows.map(([kw]) => kw)).toEqual([
      'breakout keyword',
      'growing keyword',
      'flat keyword',
      'declining keyword',
      'zero keyword',
    ]);
    expect(rows[0]).toEqual(['breakout keyword', null, true]);
    expect(rows[1]).toEqual(['growing keyword', 1.5, false]);
    expect(rows[2]).toEqual(['flat keyword', 0, false]);
    expect(rows[3]).toEqual(['declining keyword', -0.5, false]);
    expect(rows[4]).toEqual(['zero keyword', null, false]);
  });

  it('handles unknown metric keys safely in calculateKeywordGrowth', () => {
    const rows = calculateKeywordGrowth({ kw: [100, 200] }, 'isNew');
    expect(rows).toEqual([['kw', null, false]]);
  });

  it('formats New, missing, flat, positive, and negative metrics cleanly', () => {
    expect(formatGrowthMetric(null, true)).toBe('New');
    expect(
      formatGrowthMetric(null, true, { signed: true, emptyLabel: '-' })
    ).toBe('New');
    expect(formatGrowthMetric(null, false)).toBe('N/A');
    expect(
      formatGrowthMetric(null, false, { signed: true, emptyLabel: '-' })
    ).toBe('-');
    expect(formatGrowthMetric(0, false, { signed: true })).toBe('0%');
    expect(formatGrowthMetric(1.5, false, { signed: true })).toBe('+150%');
    expect(formatGrowthMetric(1.5, false)).toBe('150%');
    expect(formatGrowthMetric(-0.25, false, { signed: true })).toBe('-25%');
  });

  it('safely extracts growth metric values from current and legacy objects', () => {
    expect(
      getGrowthMetricValue(
        {
          growthYoY: null,
          isNewByMetric: { yoy: true },
        },
        'yoy'
      )
    ).toEqual({ value: null, isNew: true });

    expect(getGrowthMetricValue({ yearOverYearGrowth: 0.4 }, 'yoy')).toEqual({
      value: 0.4,
      isNew: false,
    });

    expect(getGrowthMetricValue({ growthMoM: 0 }, 'mom')).toEqual({
      value: 0,
      isNew: false,
    });
  });

  it('labels breakout keywords as "New" in both Apps Script and Cloud Run insights prompts', () => {
    const rows = calculateKeywordGrowth(
      {
        'breakout ai glasses': [...new Array(23).fill(0), 5000],
        'steady keyword': new Array(24).fill(1000),
        'empty keyword': [],
      },
      'three_months_vs_avg'
    );

    const appsScriptPrompt = getAppsScriptInsightsPrompt(
      rows,
      ['glasses'],
      'Last 3 Months vs Prev Avg',
      'English',
      undefined
    );
    const cloudRunPrompt = getCloudRunInsightsPrompt(
      rows,
      ['glasses'],
      'Last 3 Months vs Prev Avg',
      'English'
    );

    for (const prompt of [appsScriptPrompt, cloudRunPrompt]) {
      expect(prompt).toContain('"breakout ai glasses, New"');
      expect(prompt).toContain('"steady keyword, 0%"');
      expect(prompt).toContain('"empty keyword, N/A"');
      expect(prompt.indexOf('breakout ai glasses')).toBeLessThan(
        prompt.indexOf('steady keyword')
      );
    }
  });
});
