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

import * as path from 'path';
import type { enums } from 'google-ads-api';
import { getHistoricalMetricsOptions as getAppsScriptHistoricalMetricsOptions } from '../src/ideas';

type MonthName =
  | 'JANUARY'
  | 'FEBRUARY'
  | 'MARCH'
  | 'APRIL'
  | 'MAY'
  | 'JUNE'
  | 'JULY'
  | 'AUGUST'
  | 'SEPTEMBER'
  | 'OCTOBER'
  | 'NOVEMBER'
  | 'DECEMBER';

interface YearMonthExpectation {
  year: number;
  month: MonthName;
}

// Matches Google Ads API MonthOfYear proto enum values (0=UNSPECIFIED,
// 1=UNKNOWN, 2=JANUARY ... 13=DECEMBER).
const MONTH_OF_YEAR: Record<MonthName, enums.MonthOfYear> = {
  JANUARY: 2 as enums.MonthOfYear,
  FEBRUARY: 3 as enums.MonthOfYear,
  MARCH: 4 as enums.MonthOfYear,
  APRIL: 5 as enums.MonthOfYear,
  MAY: 6 as enums.MonthOfYear,
  JUNE: 7 as enums.MonthOfYear,
  JULY: 8 as enums.MonthOfYear,
  AUGUST: 9 as enums.MonthOfYear,
  SEPTEMBER: 10 as enums.MonthOfYear,
  OCTOBER: 11 as enums.MonthOfYear,
  NOVEMBER: 12 as enums.MonthOfYear,
  DECEMBER: 13 as enums.MonthOfYear,
};

// Mock google-ads-api resolved from gcp/src/lib so Cloud Run tests verify
// MonthOfYear enum mapping without initializing the gRPC API client.
// eslint-disable-next-line n/no-unpublished-require
const gcpGoogleAdsApiPath = require.resolve('google-ads-api', {
  paths: [path.resolve(__dirname, '../gcp/src/lib')],
});

jest.doMock(gcpGoogleAdsApiPath, () => ({
  enums: {
    MonthOfYear: MONTH_OF_YEAR,
  },
}));

// Baseline coverage across all 12 calendar months with lookbackYears=2
// (26-month inclusive range from now - 2y - 2m through now - 1m).
const allMonthsCases: Array<{
  label: string;
  now: Date;
  expectedStart: YearMonthExpectation;
  expectedEnd: YearMonthExpectation;
}> = [
  {
    label: 'January 2027 (wraps both start and end years)',
    now: new Date(2027, 0, 15),
    expectedStart: { year: 2024, month: 'NOVEMBER' },
    expectedEnd: { year: 2026, month: 'DECEMBER' },
  },
  {
    label: 'February 2027 (wraps start year only)',
    now: new Date(2027, 1, 15),
    expectedStart: { year: 2024, month: 'DECEMBER' },
    expectedEnd: { year: 2027, month: 'JANUARY' },
  },
  {
    label: 'March 2027',
    now: new Date(2027, 2, 15),
    expectedStart: { year: 2025, month: 'JANUARY' },
    expectedEnd: { year: 2027, month: 'FEBRUARY' },
  },
  {
    label: 'April 2027',
    now: new Date(2027, 3, 15),
    expectedStart: { year: 2025, month: 'FEBRUARY' },
    expectedEnd: { year: 2027, month: 'MARCH' },
  },
  {
    label: 'May 2027',
    now: new Date(2027, 4, 15),
    expectedStart: { year: 2025, month: 'MARCH' },
    expectedEnd: { year: 2027, month: 'APRIL' },
  },
  {
    label: 'June 2027',
    now: new Date(2027, 5, 15),
    expectedStart: { year: 2025, month: 'APRIL' },
    expectedEnd: { year: 2027, month: 'MAY' },
  },
  {
    label: 'July 2027',
    now: new Date(2027, 6, 15),
    expectedStart: { year: 2025, month: 'MAY' },
    expectedEnd: { year: 2027, month: 'JUNE' },
  },
  {
    label: 'August 2027',
    now: new Date(2027, 7, 15),
    expectedStart: { year: 2025, month: 'JUNE' },
    expectedEnd: { year: 2027, month: 'JULY' },
  },
  {
    label: 'September 2027',
    now: new Date(2027, 8, 15),
    expectedStart: { year: 2025, month: 'JULY' },
    expectedEnd: { year: 2027, month: 'AUGUST' },
  },
  {
    label: 'October 2027',
    now: new Date(2027, 9, 15),
    expectedStart: { year: 2025, month: 'AUGUST' },
    expectedEnd: { year: 2027, month: 'SEPTEMBER' },
  },
  {
    label: 'November 2026',
    now: new Date(2026, 10, 15),
    expectedStart: { year: 2024, month: 'SEPTEMBER' },
    expectedEnd: { year: 2026, month: 'OCTOBER' },
  },
  {
    label: 'December 2026',
    now: new Date(2026, 11, 15),
    expectedStart: { year: 2024, month: 'OCTOBER' },
    expectedEnd: { year: 2026, month: 'NOVEMBER' },
  },
];

// Exact boundary timestamps across Dec/Jan, Jan/Feb, and Feb/Mar rollovers
// where start and/or end transition across calendar years.
const rolloverBoundaryCases: Array<{
  label: string;
  now: Date;
  expectedStart: YearMonthExpectation;
  expectedEnd: YearMonthExpectation;
}> = [
  {
    label: 'December 31, 2026 23:59:59.999 (just before year rollover)',
    now: new Date(2026, 11, 31, 23, 59, 59, 999),
    expectedStart: { year: 2024, month: 'OCTOBER' },
    expectedEnd: { year: 2026, month: 'NOVEMBER' },
  },
  {
    label: 'January 1, 2027 00:00:00.000 (immediately after year rollover)',
    now: new Date(2027, 0, 1, 0, 0, 0, 0),
    expectedStart: { year: 2024, month: 'NOVEMBER' },
    expectedEnd: { year: 2026, month: 'DECEMBER' },
  },
  {
    label: 'January 31, 2027 23:59:59.999 (end of January)',
    now: new Date(2027, 0, 31, 23, 59, 59, 999),
    expectedStart: { year: 2024, month: 'NOVEMBER' },
    expectedEnd: { year: 2026, month: 'DECEMBER' },
  },
  {
    label: 'February 1, 2027 00:00:00.000 (end enters 2027, start stays 2024)',
    now: new Date(2027, 1, 1, 0, 0, 0, 0),
    expectedStart: { year: 2024, month: 'DECEMBER' },
    expectedEnd: { year: 2027, month: 'JANUARY' },
  },
  {
    label:
      'February 28, 2027 23:59:59.999 (last moment with wrapped start year)',
    now: new Date(2027, 1, 28, 23, 59, 59, 999),
    expectedStart: { year: 2024, month: 'DECEMBER' },
    expectedEnd: { year: 2027, month: 'JANUARY' },
  },
  {
    label: 'March 1, 2027 00:00:00.000 (start enters 2025 JANUARY)',
    now: new Date(2027, 2, 1, 0, 0, 0, 0),
    expectedStart: { year: 2025, month: 'JANUARY' },
    expectedEnd: { year: 2027, month: 'FEBRUARY' },
  },
];

// Verifies start.year shifts with lookbackYears (0-3) for both rollover
// (January) and mid-year (June) dates while end stays anchored to now - 1m.
const lookbackYearsCases: Array<{
  label: string;
  lookbackYears: number;
  now: Date;
  expectedStart: YearMonthExpectation;
  expectedEnd: YearMonthExpectation;
}> = [
  {
    label: 'lookbackYears=0 in January 2027 (both bounds wrap to 2026)',
    lookbackYears: 0,
    now: new Date(2027, 0, 15),
    expectedStart: { year: 2026, month: 'NOVEMBER' },
    expectedEnd: { year: 2026, month: 'DECEMBER' },
  },
  {
    label: 'lookbackYears=1 in January 2027',
    lookbackYears: 1,
    now: new Date(2027, 0, 15),
    expectedStart: { year: 2025, month: 'NOVEMBER' },
    expectedEnd: { year: 2026, month: 'DECEMBER' },
  },
  {
    label: 'lookbackYears=2 in January 2027',
    lookbackYears: 2,
    now: new Date(2027, 0, 15),
    expectedStart: { year: 2024, month: 'NOVEMBER' },
    expectedEnd: { year: 2026, month: 'DECEMBER' },
  },
  {
    label: 'lookbackYears=3 in January 2027',
    lookbackYears: 3,
    now: new Date(2027, 0, 15),
    expectedStart: { year: 2023, month: 'NOVEMBER' },
    expectedEnd: { year: 2026, month: 'DECEMBER' },
  },
  {
    label: 'lookbackYears=0 in June 2027 (same year)',
    lookbackYears: 0,
    now: new Date(2027, 5, 15),
    expectedStart: { year: 2027, month: 'APRIL' },
    expectedEnd: { year: 2027, month: 'MAY' },
  },
  {
    label: 'lookbackYears=1 in June 2027',
    lookbackYears: 1,
    now: new Date(2027, 5, 15),
    expectedStart: { year: 2026, month: 'APRIL' },
    expectedEnd: { year: 2027, month: 'MAY' },
  },
  {
    label: 'lookbackYears=3 in June 2027',
    lookbackYears: 3,
    now: new Date(2027, 5, 15),
    expectedStart: { year: 2024, month: 'APRIL' },
    expectedEnd: { year: 2027, month: 'MAY' },
  },
];

// Regression cases for month-end (Mar 31, May 31) and leap-day (Feb 29) dates
// that previously overflowed when mutating Dates via setMonth().
const monthEndAndLeapYearCases: Array<{
  now: Date;
  expectedStart: YearMonthExpectation;
  expectedEnd: YearMonthExpectation;
}> = [
  {
    now: new Date(2027, 2, 31),
    expectedStart: { year: 2025, month: 'JANUARY' },
    expectedEnd: { year: 2027, month: 'FEBRUARY' },
  },
  {
    now: new Date(2027, 4, 31),
    expectedStart: { year: 2025, month: 'MARCH' },
    expectedEnd: { year: 2027, month: 'APRIL' },
  },
  {
    now: new Date(2028, 1, 29),
    expectedStart: { year: 2025, month: 'DECEMBER' },
    expectedEnd: { year: 2028, month: 'JANUARY' },
  },
];

// Dedicated early-year cases (Jan-Apr) verifying the end bound independently.
const earlyYearEndBoundCases: Array<{
  label: string;
  now: Date;
  expectedEnd: YearMonthExpectation;
}> = [
  {
    label: 'January 1, 2027 (rolls end year back to 2026)',
    now: new Date(2027, 0, 1),
    expectedEnd: { year: 2026, month: 'DECEMBER' },
  },
  {
    label: 'January 15, 2027',
    now: new Date(2027, 0, 15),
    expectedEnd: { year: 2026, month: 'DECEMBER' },
  },
  {
    label: 'January 31, 2027 (month-end)',
    now: new Date(2027, 0, 31),
    expectedEnd: { year: 2026, month: 'DECEMBER' },
  },
  {
    label: 'February 1, 2027 (end stays in 2027)',
    now: new Date(2027, 1, 1),
    expectedEnd: { year: 2027, month: 'JANUARY' },
  },
  {
    label: 'February 15, 2027',
    now: new Date(2027, 1, 15),
    expectedEnd: { year: 2027, month: 'JANUARY' },
  },
  {
    label: 'February 29, 2028 (leap day)',
    now: new Date(2028, 1, 29),
    expectedEnd: { year: 2028, month: 'JANUARY' },
  },
  {
    label: 'March 1, 2027',
    now: new Date(2027, 2, 1),
    expectedEnd: { year: 2027, month: 'FEBRUARY' },
  },
  {
    label: 'March 31, 2027 (no month-end overflow into March)',
    now: new Date(2027, 2, 31),
    expectedEnd: { year: 2027, month: 'FEBRUARY' },
  },
  {
    label: 'April 1, 2027',
    now: new Date(2027, 3, 1),
    expectedEnd: { year: 2027, month: 'MARCH' },
  },
  {
    label: 'April 30, 2027',
    now: new Date(2027, 3, 30),
    expectedEnd: { year: 2027, month: 'MARCH' },
  },
];

interface YearMonth<TMonth> {
  year: number;
  month: TMonth;
}

interface HistoricalMetricsTestHelpers<TResult, TMonth> {
  buildExpected: (
    start: YearMonthExpectation,
    end: YearMonthExpectation
  ) => TResult;
  getRange: (result: TResult) => {
    start: YearMonth<TMonth>;
    end: YearMonth<TMonth>;
  };
  toExpectedMonth: (month: MonthName) => TMonth;
}

/** Builds the expected Apps Script payload (camelCase, string month names). */
const expectedAppsScriptOptions = (
  start: YearMonthExpectation,
  end: YearMonthExpectation
) => ({
  includeAverageCpc: true,
  yearMonthRange: { start, end },
});

/** Builds the expected Cloud Run payload (snake_case, MonthOfYear enums). */
const expectedCloudRunOptions = (
  start: YearMonthExpectation,
  end: YearMonthExpectation
) => ({
  include_average_cpc: true,
  year_month_range: {
    start: { year: start.year, month: MONTH_OF_YEAR[start.month] },
    end: { year: end.year, month: MONTH_OF_YEAR[end.month] },
  },
});

/**
 * Defines the shared date-range test suite for both the Apps Script and
 * Cloud Run `getHistoricalMetricsOptions` implementations.
 */
function defineHistoricalMetricsTests<TResult, TMonth>(
  label: string,
  getFn: () => (lookbackYears: number, now?: Date) => TResult,
  helpers: HistoricalMetricsTestHelpers<TResult, TMonth>
) {
  const { buildExpected, getRange, toExpectedMonth } = helpers;

  describe(`getHistoricalMetricsOptions (${label})`, () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    test.each(allMonthsCases)(
      'computes correct range for $label',
      ({ now, expectedStart, expectedEnd }) => {
        expect(getFn()(2, now)).toEqual(
          buildExpected(expectedStart, expectedEnd)
        );
      }
    );

    test.each(rolloverBoundaryCases)(
      'returns expected start/end month and year at rollover boundary: $label',
      ({ now, expectedStart, expectedEnd }) => {
        const result = getFn()(2, now);
        const { start, end } = getRange(result);

        expect(start.year).toBe(expectedStart.year);
        expect(start.month).toBe(toExpectedMonth(expectedStart.month));
        expect(end.year).toBe(expectedEnd.year);
        expect(end.month).toBe(toExpectedMonth(expectedEnd.month));
        expect(result).toEqual(buildExpected(expectedStart, expectedEnd));
      }
    );

    describe('end bound (early-year months)', () => {
      test.each(earlyYearEndBoundCases)(
        'computes end bound for $label',
        ({ now, expectedEnd }) => {
          const { end } = getRange(getFn()(2, now));
          expect(end).toEqual({
            year: expectedEnd.year,
            month: toExpectedMonth(expectedEnd.month),
          });
        }
      );

      test.each([0, 1, 2, 3])(
        'keeps January end bound independent of lookbackYears=%i',
        lookbackYears => {
          const { end } = getRange(
            getFn()(lookbackYears, new Date(2027, 0, 15))
          );
          expect(end).toEqual({
            year: 2026,
            month: toExpectedMonth('DECEMBER'),
          });
        }
      );
    });

    test.each(lookbackYearsCases)(
      'applies lookbackYears accurately for $label',
      ({ lookbackYears, now, expectedStart, expectedEnd }) => {
        expect(getFn()(lookbackYears, now)).toEqual(
          buildExpected(expectedStart, expectedEnd)
        );
      }
    );

    test('does not overflow on month-end or leap-year dates', () => {
      for (const {
        now,
        expectedStart,
        expectedEnd,
      } of monthEndAndLeapYearCases) {
        expect(getFn()(2, now)).toEqual(
          buildExpected(expectedStart, expectedEnd)
        );
      }
    });

    test('does not mutate the input Date', () => {
      const now = new Date(2027, 0, 31, 12, 30, 0);
      const originalTime = now.getTime();

      expect(getFn()(1, now)).toEqual(
        buildExpected(
          { year: 2025, month: 'NOVEMBER' },
          { year: 2026, month: 'DECEMBER' }
        )
      );
      expect(now.getTime()).toBe(originalTime);
    });

    test('defaults to current system clock when now is omitted', () => {
      jest.useFakeTimers().setSystemTime(new Date(2027, 0, 15));

      expect(getFn()(2)).toEqual(
        buildExpected(
          { year: 2024, month: 'NOVEMBER' },
          { year: 2026, month: 'DECEMBER' }
        )
      );
    });
  });
}

let getCloudRunHistoricalMetricsOptions: typeof import('../gcp/src/lib/google-ads').getHistoricalMetricsOptions;

// Dynamically import after jest.doMock above so the mocked google-ads-api
// module is used when loading gcp/src/lib/google-ads.ts.
beforeAll(async () => {
  const mod = await import('../gcp/src/lib/google-ads');
  getCloudRunHistoricalMetricsOptions = mod.getHistoricalMetricsOptions;
});

defineHistoricalMetricsTests(
  'Apps Script',
  () => getAppsScriptHistoricalMetricsOptions,
  {
    buildExpected: expectedAppsScriptOptions,
    getRange: result => result.yearMonthRange,
    toExpectedMonth: month => month,
  }
);

defineHistoricalMetricsTests(
  'Cloud Run',
  () => getCloudRunHistoricalMetricsOptions,
  {
    buildExpected: expectedCloudRunOptions,
    getRange: result => result.year_month_range,
    toExpectedMonth: month => MONTH_OF_YEAR[month],
  }
);
