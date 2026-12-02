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

import { services } from 'google-ads-api';
import { chunk, fetchJson, getScriptProperties } from './util';

export const MAX_KEYWORDS_PER_REQUEST = 10000; // See https://developers.google.com/google-ads/api/rest/reference/rest/v15/customers/generateKeywordHistoricalMetrics for details
export const LOOKBACK_YEARS = 2;
// https://developers.google.com/google-ads/api/rest/reference/rest/v18/customers/generateKeywordIdeas
export const MAX_NUMBER_OF_KEYWORD_SEED_IDEAS = 20;

export const getDeveloperToken = () => getScriptProperties('DEVELOPER_TOKEN');
export const getCustomerId = () => {
  const id = getScriptProperties('ADS_ACCOUNT_ID');
  return id ? id.toString().replace(/-/g, '').trim() : '';
};
export const ADS_VERSION = 'v23';
export const ADS_ENDPOINT = `https://googleads.googleapis.com/${ADS_VERSION}`;

export const addGoogleAdsAuth = (payload, loginCustomerId = '') => {
  const id = loginCustomerId || getCustomerId();
  const headers: Record<string, string> = {
    'developer-token': getDeveloperToken(),
    'Authorization': 'Bearer ' + ScriptApp.getOAuthToken(),
  };
  if (id) {
    headers['login-customer-id'] = id;
  }
  return Object.assign(
    { payload },
    {
      method: 'POST',
      contentType: 'application/json',
      muteHttpExceptions: true,
      headers,
    }
  );
};

export const post = (service, params) => {
  return fetchJson(
    `${ADS_ENDPOINT}/${service}`,
    addGoogleAdsAuth(JSON.stringify(params))
  );
};

const monthsOfYear = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
];
/**
 * Builds the historical metrics options payload with a consistent year/month
 * range ending at the previous month and starting `lookbackYears` years and
 * two months prior to `now`.
 *
 * @param lookbackYears - Number of years to look back for historical metrics.
 * @param now - Reference date (defaults to current time; injectable for tests).
 * @returns Historical metrics options with `includeAverageCpc` and
 *     `yearMonthRange`.
 */
export const getHistoricalMetricsOptions = (
  lookbackYears: number,
  now: Date = new Date()
) => {
  // Compute start and end as coupled Date objects from a single `now` Date
  // (instead of separate year/month offset helpers) so that:
  // - both bounds stay consistent across month/year boundaries
  // - anchoring to day 1 prevents month-end overflow (e.g., Mar 31 -> Feb)
  // - negative months roll back the year properly (e.g., Jan -> prior Dec)
  const start = new Date(
    now.getFullYear() - lookbackYears,
    now.getMonth() - 2,
    1
  );
  const end = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return {
    includeAverageCpc: true,
    yearMonthRange: {
      start: {
        year: start.getFullYear(),
        month: monthsOfYear[start.getMonth()],
      },
      end: {
        year: end.getFullYear(),
        month: monthsOfYear[end.getMonth()],
      },
    },
  };
};

export function getHistoricalMetrics(
  keywords,
  criteriaId,
  lookbackYears = LOOKBACK_YEARS
): services.GenerateKeywordHistoricalMetricsResult[] {
  const results = chunk(keywords, MAX_KEYWORDS_PER_REQUEST).map(keywords => {
    Utilities.sleep(1000); // respect 1qps quota from keyword planner
    return post(
      `customers/${getCustomerId()}:generateKeywordHistoricalMetrics`,
      {
        keywords,
        geoTargetConstants: criteriaId
          ? [`geoTargetConstants/${criteriaId}`]
          : undefined,
        keywordPlanNetwork: 'GOOGLE_SEARCH',
        historicalMetricsOptions: getHistoricalMetricsOptions(lookbackYears),
      }
    );
  });
  // return "flat" list of results
  return results.flatMap(res => res.results);
}

export const generateKeywordIdeas = (
  seedKeywords,
  geoCriteriaID,
  languageCriteriaID,
  maxIdeas = 10000,
  lookbackYears = LOOKBACK_YEARS
) => {
  return chunk(seedKeywords, MAX_NUMBER_OF_KEYWORD_SEED_IDEAS).flatMap(
    keywords => {
      const results = [];
      const request = {
        pageSize: maxIdeas
          ? Math.min(maxIdeas, MAX_KEYWORDS_PER_REQUEST)
          : undefined, // A maximum of 10,000 results may be returned
        keywordPlanNetwork: 'GOOGLE_SEARCH',
        // See https://developers.google.com/google-ads/api/data/geotargets
        geo_target_constants: geoCriteriaID
          ? [`geoTargetConstants/${geoCriteriaID}`]
          : [],
        // See https://developers.google.com/google-ads/api/data/codes-formats#languages
        language: languageCriteriaID
          ? `languageConstants/${languageCriteriaID}`
          : undefined, // The resource name of the language to target. Each keyword belongs to some set of languages; a keyword is included if language is one of its languages. If not set, all keywords will be included.
        historicalMetricsOptions: getHistoricalMetricsOptions(lookbackYears),
        keywordSeed: { keywords },
        pageToken: undefined,
      };
      do {
        // to respect max 1qps limit
        Utilities.sleep(1000);
        const response = post(
          `customers/${getCustomerId()}:generateKeywordIdeas`,
          request
        );
        results.push(...(response.results || []));
        request.pageToken = response.nextPageToken;
      } while (request.pageToken && results.length < maxIdeas);
      return results;
    }
  );
};
