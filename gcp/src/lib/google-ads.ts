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

import {Customer, GoogleAdsApi, enums, services} from 'google-ads-api';
import {chunk, getEnvVar, sleep} from './utils';

// Load credentials from environment variables
const clientId = getEnvVar('GOOGLE_ADS_CLIENT_ID', '');
const clientSecret = getEnvVar('GOOGLE_ADS_CLIENT_SECRET', '');
const refreshToken = getEnvVar('GOOGLE_ADS_REFRESH_TOKEN', '');
const customerId = getEnvVar('GOOGLE_ADS_CUSTOMER_ID', '');

/**
 * Options for constructing a Google Ads API v25 customer client.
 */
export interface GoogleAdsCustomerConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  customerId: string;
  loginCustomerId?: string;
}

/**
 * Creates a Google Ads API v25 `Customer` client that omits the empty
 * `developer-token` header on outbound gRPC and REST requests.
 *
 * Developer tokens were sunset on September 9, 2026:
 * - Policy & migration guide:
 *   https://developers.google.com/google-ads/api/docs/api-policy/developer-token
 * - Announcement blog post:
 *   https://developers.google.com/ads/blog/posts/2026/09/new-onboarding-experience-for-google-ads-api
 *
 * While the API accepts requests when the `developer-token` header is omitted,
 * sending an empty `developer-token: ""` header is rejected with
 * `DEVELOPER_TOKEN_PARAMETER_MISSING`. Because `google-ads-api@25.1.0` still
 * requires `developer_token: string` in `ClientOptions` and unconditionally
 * assigns `callHeaders['developer-token']`, we wrap the instance's
 * `callHeaders` getter to strip the empty header.
 *
 * Upstream tracking:
 * - https://github.com/Opteo/google-ads-api/pull/550
 * - https://github.com/Opteo/google-ads-api/issues/553
 * - Fixed in `google-ads-api@26.1.0` (breaking ESM + API v26.1 release):
 *   https://github.com/Opteo/google-ads-api/pull/555
 * Remove this workaround once GIGA upgrades to `google-ads-api@26.1.0`+.
 *
 * @param options - OAuth credentials and customer identifiers.
 * @returns A configured Google Ads API `Customer` instance.
 */
export function createGoogleAdsCustomer(
  options: GoogleAdsCustomerConfig,
): Customer {
  const client = new GoogleAdsApi({
    client_id: options.clientId.trim(),
    client_secret: options.clientSecret.trim(),
    developer_token: '',
  });

  const rawLoginCustomerId =
    options.loginCustomerId ?? getEnvVar('GOOGLE_ADS_LOGIN_CUSTOMER_ID', '');
  const normalizedLoginCustomerId = rawLoginCustomerId
    .trim()
    .replace(/-/g, '');
  const customer = client.Customer({
    customer_id: options.customerId.trim().replace(/-/g, ''),
    refresh_token: options.refreshToken.trim(),
    ...(normalizedLoginCustomerId
      ? {login_customer_id: normalizedLoginCustomerId}
      : {}),
  });

  // Walk the prototype chain to locate Service.prototype's `callHeaders`
  // getter without coupling to inheritance depth or mutating global prototypes.
  let proto: object | null = Object.getPrototypeOf(customer);
  let callHeadersGetter: (() => Record<string, string>) | undefined;
  while (proto) {
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'callHeaders');
    if (descriptor?.get) {
      callHeadersGetter = descriptor.get as () => Record<string, string>;
      break;
    }
    proto = Object.getPrototypeOf(proto);
  }

  if (!callHeadersGetter) {
    throw new Error(
      'Unable to locate Service.prototype.callHeaders getter on google-ads-api Customer instance; verify google-ads-api version compatibility.',
    );
  }

  const originalCallHeadersGetter = callHeadersGetter;
  Object.defineProperty(customer, 'callHeaders', {
    configurable: true,
    get(): Record<string, string> {
      const headers = {...originalCallHeadersGetter.call(customer)};
      if (!headers['developer-token']) {
        delete headers['developer-token'];
      }
      return headers;
    },
  });

  return customer;
}

/**
 * Represents a keyword idea returned by the Google Ads API.
 */
export interface KeywordIdea {
  /** The text of the keyword idea. */
  text: string;
  /** The average monthly searches for the keyword. */
  avgMonthlySearches: number;
  /** The competition level for the keyword (e.g., "HIGH", "MEDIUM", "LOW"). */
  competition: string;
  /** The competition index for the keyword (0-100). */
  competitionIndex: number | null;
  /** The low range top of page bid in micros. */
  lowTopOfPageBidMicros: number | null;
  /** The high range top of page bid in micros. */
  highTopOfPageBidMicros: number | null;
  /** The monthly search volumes for the past 12 months. */
  monthlySearchVolumes: {
    month: string;
    year: number;
    monthlySearches: number;
  }[];
  /** A list of close variants for the keyword. */
  closeVariants: string[];
  averageCpcMicros: number | null;
}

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
 * Converts a normalized Date's month to the Google Ads MonthOfYear enum.
 * Keeps month lookup coupled to a Date instead of computing month and year
 * offsets independently.
 *
 * @param date - The normalized date whose month should be converted.
 * @returns The Google Ads API MonthOfYear enum value.
 */
const toMonthOfYear = (date: Date) =>
  enums.MonthOfYear[
    monthsOfYear[date.getMonth()] as keyof typeof enums.MonthOfYear
  ];

/**
 * Builds the historical metrics options payload with a consistent year/month
 * range ending at the previous month and starting `lookbackYears` years and
 * two months prior to `now`.
 *
 * @param lookbackYears - Number of years to look back for historical metrics.
 * @param now - Reference date (defaults to current time; injectable for tests).
 * @returns Historical metrics options with `include_average_cpc` and
 *     `year_month_range`.
 */
export const getHistoricalMetricsOptions = (
  lookbackYears: number,
  now: Date = new Date(),
) => {
  // Compute start and end as coupled Date objects from a single `now` Date
  // (instead of separate year/month offset helpers) so that:
  // - both bounds stay consistent across month/year boundaries
  // - anchoring to day 1 prevents month-end overflow (e.g., Mar 31 -> Feb)
  // - negative months roll back the year properly (e.g., Jan -> prior Dec)
  const start = new Date(
    now.getFullYear() - lookbackYears,
    now.getMonth() - 2,
    1,
  );
  const end = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return {
    include_average_cpc: true,
    year_month_range: {
      start: {year: start.getFullYear(), month: toMonthOfYear(start)},
      end: {year: end.getFullYear(), month: toMonthOfYear(end)},
    },
  };
};

/**
 * Generates keyword ideas based on a list of seed keywords.
 * Respects the maximum number of seed keywords per request by chunking the input.
 * Enforces a 1 QPS rate limit by delaying subsequent requests.
 *
 * @param keywords - An array of seed keywords to generate ideas from.
 * @returns A promise that resolves to an array of KeywordIdea objects.
 */
async function getKeywordIdeas(
  options: {keywords?: string[]; url?: string},
  pageSize?: number,
): Promise<KeywordIdea[]> {
  const {keywords = [], url} = options;
  const normalizedCustomerId = customerId.trim().replace(/-/g, '');
  const customer = createGoogleAdsCustomer({
    clientId,
    clientSecret,
    refreshToken,
    customerId: normalizedCustomerId,
  });

  // See `keyword_seed` in https://developers.google.com/google-ads/api/reference/rpc/v25/GenerateKeywordIdeasRequest
  const MAX_NUMBER_OF_KEYWORD_SEED_IDEAS = 20;

  // If a URL is provided, we don't need to chunk the keywords as there are none,
  // but if both are provided, we should probably still chunk the keywords.
  // However, usually it's one or the other.
  // For simplicity, if url is provided and no keywords, we just do one request.
  const chunks =
    keywords.length > 0
      ? chunk(keywords, MAX_NUMBER_OF_KEYWORD_SEED_IDEAS)
      : [[]];

  const results = await chunks.reduce(
    async (accPromise, chunkedKeywords, i) => {
      const acc = await accPromise;
      if (i > 0) {
        await sleep(1000);
      }

      const seedParams: Record<string, unknown> = {};
      if (url && chunkedKeywords.length > 0) {
        seedParams.keyword_and_url_seed = {url, keywords: chunkedKeywords};
      } else if (url) {
        seedParams.site_seed = {site: url};
      } else {
        seedParams.keyword_seed = {keywords: chunkedKeywords};
      }

      const requestPayload = {
        customer_id: normalizedCustomerId,
        ...seedParams,
        ...(pageSize !== undefined && {page_size: pageSize}),
        keyword_plan_network: enums.KeywordPlanNetwork.GOOGLE_SEARCH,
        historical_metrics_options: getHistoricalMetricsOptions(2),
      };

      const payload = new services.GenerateKeywordIdeasRequest(requestPayload);
      const response =
        await customer.keywordPlanIdeas.generateKeywordIdeas(payload);

      // The response can be an array of results directly or an object with results
      const chunkResults = Array.isArray(response)
        ? response
        : (response as {results?: unknown[]}).results || [];
      const mappedResults = chunkResults.map((idea: unknown) => {
        const i = idea as {
          text?: string;
          keyword_idea_metrics?: {
            avg_monthly_searches?: string | number;
            avgMonthlySearches?: string | number;
            competition?: string;
            monthly_search_volumes?: {
              month?: string | number;
              year?: string | number;
              monthly_searches?: string | number;
              monthlySearches?: string | number;
            }[];
            competition_index?: string | number;
            competitionIndex?: string | number;
            low_top_of_page_bid_micros?: string | number;
            lowTopOfPageBidMicros?: string | number;
            high_top_of_page_bid_micros?: string | number;
            highTopOfPageBidMicros?: string | number;
            average_cpc_micros?: string | number;
            averageCpcMicros?: string | number;
          };
          close_variants?: string[];
          closeVariants?: string[];
        };
        return {
          text: i.text || '',
          avgMonthlySearches:
            Number(
              i.keyword_idea_metrics?.avg_monthly_searches ??
                i.keyword_idea_metrics?.avgMonthlySearches,
            ) || 0,
          competition: i.keyword_idea_metrics?.competition || 'UNKNOWN',
          monthlySearchVolumes:
            i.keyword_idea_metrics?.monthly_search_volumes?.map(vol => ({
              month:
                typeof vol.month === 'number' || !isNaN(Number(vol.month))
                  ? enums.MonthOfYear[Number(vol.month)]
                  : String(vol.month),
              year: Number(vol.year),
              monthlySearches:
                Number(vol.monthly_searches ?? vol.monthlySearches) || 0,
            })) || [],
          closeVariants: i.close_variants ?? i.closeVariants ?? [],
          competitionIndex:
            (i.keyword_idea_metrics?.competition_index ??
              i.keyword_idea_metrics?.competitionIndex) != null
              ? Number(
                  i.keyword_idea_metrics?.competition_index ??
                    i.keyword_idea_metrics?.competitionIndex,
                )
              : null,
          lowTopOfPageBidMicros:
            (i.keyword_idea_metrics?.low_top_of_page_bid_micros ??
              i.keyword_idea_metrics?.lowTopOfPageBidMicros) != null
              ? Number(
                  i.keyword_idea_metrics?.low_top_of_page_bid_micros ??
                    i.keyword_idea_metrics?.lowTopOfPageBidMicros,
                )
              : null,
          highTopOfPageBidMicros:
            (i.keyword_idea_metrics?.high_top_of_page_bid_micros ??
              i.keyword_idea_metrics?.highTopOfPageBidMicros) != null
              ? Number(
                  i.keyword_idea_metrics?.high_top_of_page_bid_micros ??
                    i.keyword_idea_metrics?.highTopOfPageBidMicros,
                )
              : null,
          averageCpcMicros:
            (i.keyword_idea_metrics?.average_cpc_micros ??
              i.keyword_idea_metrics?.averageCpcMicros) != null
              ? Number(
                  i.keyword_idea_metrics?.average_cpc_micros ??
                    i.keyword_idea_metrics?.averageCpcMicros,
                )
              : null,
        };
      });
      return acc.concat(mappedResults);
    },
    Promise.resolve([] as KeywordIdea[]),
  );

  return results;
}

/**
 * Generates keyword ideas based on a website URL.
 *
 * @param url - The website URL to generate keyword ideas from.
 * @param pageSize - The maximum number of ideas to return.
 * @returns A promise that resolves to an array of KeywordIdea objects.
 */
export async function getKeywordIdeasFromUrl(
  url: string,
  pageSize?: number,
): Promise<KeywordIdea[]> {
  return getKeywordIdeas({url}, pageSize);
}

/**
 * Generates keyword ideas based on a list of seed keywords.
 * Respects the maximum number of seed keywords per request by chunking the input.
 *
 * @param keywords - An array of seed keywords to generate ideas from.
 * @param pageSize - The maximum number of ideas to return.
 * @returns A promise that resolves to an array of KeywordIdea objects.
 */
export async function getKeywordIdeasFromSeed(
  keywords: string[],
  pageSize?: number,
): Promise<KeywordIdea[]> {
  return getKeywordIdeas({keywords}, pageSize);
}

/**
 * Represents historical metrics for a keyword.
 */
export interface HistoricalMetrics {
  /** The metrics data for the keyword. */
  metrics: {
    /** The average monthly searches for the keyword. */
    avgMonthlySearches: number;
    /** The competition level for the keyword. */
    competition: string;
    /** The competition index for the keyword (0-100). */
    competitionIndex: number | null;
    /** The low range top of page bid in micros. */
    lowTopOfPageBidMicros: number | null;
    /** The high range top of page bid in micros. */
    highTopOfPageBidMicros: number | null;
    /** The monthly search volumes for the past 12 months. */
    monthlySearchVolumes: {
      month: string;
      year: number;
      monthlySearches: number;
    }[];
    /** A list of close variants for the keyword. */
    closeVariants: string[];
    averageCpcMicros: number | null;
  };
  /** The text of the keyword. */
  text: string;
}

/**
 * Retrieves historical metrics for a list of keywords.
 * Respects the maximum number of keywords per request by chunking the input.
 * Enforces a 1 QPS rate limit by delaying subsequent requests.
 *
 * @param keywords - An array of keywords to retrieve metrics for.
 * @returns A promise that resolves to an array of HistoricalMetrics objects.
 */
export async function getHistoricalMetrics(
  keywords: string[],
): Promise<HistoricalMetrics[]> {
  // See `keywords[]` in https://developers.google.com/google-ads/api/reference/rpc/v25/GenerateKeywordHistoricalMetricsRequest
  const MAX_KEYWORDS_PER_REQUEST = 10000;

  const normalizedCustomerId = customerId.trim().replace(/-/g, '');
  const customer = createGoogleAdsCustomer({
    clientId,
    clientSecret,
    refreshToken,
    customerId: normalizedCustomerId,
  });

  const chunks = chunk(keywords, MAX_KEYWORDS_PER_REQUEST);
  const results = await chunks.reduce(
    async (accPromise, chunkedKeywords, i) => {
      const acc = await accPromise;
      if (i > 0) {
        await sleep(1000);
      }

      const payload = new services.GenerateKeywordHistoricalMetricsRequest({
        customer_id: normalizedCustomerId,
        keywords: chunkedKeywords,
        include_adult_keywords: false,
        keyword_plan_network: enums.KeywordPlanNetwork.GOOGLE_SEARCH,
        historical_metrics_options: getHistoricalMetricsOptions(2),
        geo_target_constants: [],
      });

      const response =
        await customer.keywordPlanIdeas.generateKeywordHistoricalMetrics(
          payload,
        );

      // The response can be an array of results directly or an object with results
      const chunkResults = Array.isArray(response)
        ? response
        : (response as {results?: unknown[]}).results || [];
      const mappedResults = chunkResults.map((metric: unknown) => {
        const m = metric as {
          text?: string;
          keyword_metrics?: {
            avg_monthly_searches?: string | number;
            avgMonthlySearches?: string | number;
            competition?: string;
            competition_index?: string | number;
            competitionIndex?: string | number;
            low_top_of_page_bid_micros?: string | number;
            lowTopOfPageBidMicros?: string | number;
            high_top_of_page_bid_micros?: string | number;
            highTopOfPageBidMicros?: string | number;
            average_cpc_micros?: string | number;
            averageCpcMicros?: string | number;
            monthly_search_volumes?: {
              month?: string | number;
              year?: string | number;
              monthly_searches?: string | number;
              monthlySearches?: string | number;
            }[];
          };
          close_variants?: string[];
          closeVariants?: string[];
        };
        return {
          text: m.text || '',
          metrics: {
            avgMonthlySearches:
              Number(
                m.keyword_metrics?.avg_monthly_searches ??
                  m.keyword_metrics?.avgMonthlySearches,
              ) || 0,
            competition: m.keyword_metrics?.competition || 'UNKNOWN',
            competitionIndex:
              (m.keyword_metrics?.competition_index ??
                m.keyword_metrics?.competitionIndex) != null
                ? Number(
                    m.keyword_metrics?.competition_index ??
                      m.keyword_metrics?.competitionIndex,
                  )
                : null,
            lowTopOfPageBidMicros:
              (m.keyword_metrics?.low_top_of_page_bid_micros ??
                m.keyword_metrics?.lowTopOfPageBidMicros) != null
                ? Number(
                    m.keyword_metrics?.low_top_of_page_bid_micros ??
                      m.keyword_metrics?.lowTopOfPageBidMicros,
                  )
                : null,
            highTopOfPageBidMicros:
              (m.keyword_metrics?.high_top_of_page_bid_micros ??
                m.keyword_metrics?.highTopOfPageBidMicros) != null
                ? Number(
                    m.keyword_metrics?.high_top_of_page_bid_micros ??
                      m.keyword_metrics?.highTopOfPageBidMicros,
                  )
                : null,
            monthlySearchVolumes:
              m.keyword_metrics?.monthly_search_volumes?.map(vol => ({
                month:
                  typeof vol.month === 'number' || !isNaN(Number(vol.month))
                    ? enums.MonthOfYear[Number(vol.month)]
                    : String(vol.month),
                year: Number(vol.year),
                monthlySearches:
                  Number(vol.monthly_searches ?? vol.monthlySearches) || 0,
              })) || [],
            closeVariants: m.close_variants ?? m.closeVariants ?? [],
            averageCpcMicros:
              (m.keyword_metrics?.average_cpc_micros ??
                m.keyword_metrics?.averageCpcMicros) != null
                ? Number(
                    m.keyword_metrics?.average_cpc_micros ??
                      m.keyword_metrics?.averageCpcMicros,
                  )
                : null,
          },
        };
      });
      return acc.concat(mappedResults);
    },
    Promise.resolve([] as HistoricalMetrics[]),
  );

  return results;
}
