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

import { createGoogleAdsCustomer } from '../gcp/src/lib/google-ads';

type CustomerWithCallHeaders = ReturnType<typeof createGoogleAdsCustomer> & {
  callHeaders: Record<string, string>;
};

const BASE_OPTIONS = {
  clientId: ' test-client-id ',
  clientSecret: ' test-client-secret ',
  refreshToken: ' test-refresh-token ',
  customerId: ' 123-456-7890 ',
};

describe('createGoogleAdsCustomer', () => {
  const originalLoginCustomerId = process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID;

  beforeEach(() => {
    delete process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    if (originalLoginCustomerId === undefined) {
      delete process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID;
    } else {
      process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID = originalLoginCustomerId;
    }
  });

  it('omits the developer-token key from callHeaders', () => {
    const customer = createGoogleAdsCustomer(
      BASE_OPTIONS
    ) as CustomerWithCallHeaders;
    const headers = customer.callHeaders;

    expect('developer-token' in headers).toBe(false);
    expect(headers['developer-token']).toBeUndefined();
    expect('login-customer-id' in headers).toBe(false);
  });

  it('forwards normalized login-customer-id when provided in options', () => {
    const customer = createGoogleAdsCustomer({
      ...BASE_OPTIONS,
      loginCustomerId: ' 987-654-3210 ',
    }) as CustomerWithCallHeaders;
    const headers = customer.callHeaders;

    expect('developer-token' in headers).toBe(false);
    expect(headers['login-customer-id']).toBe('9876543210');
  });

  it('reads GOOGLE_ADS_LOGIN_CUSTOMER_ID from env when option is omitted', () => {
    process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID = '111-222-3333';

    const customer = createGoogleAdsCustomer(
      BASE_OPTIONS
    ) as CustomerWithCallHeaders;
    const headers = customer.callHeaders;

    expect('developer-token' in headers).toBe(false);
    expect(headers['login-customer-id']).toBe('1112223333');
  });

  it('throws loudly if Service.prototype.callHeaders getter cannot be found', () => {
    const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
    jest
      .spyOn(Object, 'getOwnPropertyDescriptor')
      .mockImplementation((obj, prop) =>
        prop === 'callHeaders'
          ? undefined
          : originalGetOwnPropertyDescriptor(obj, prop)
      );

    expect(() => createGoogleAdsCustomer(BASE_OPTIONS)).toThrow(
      /Unable to locate Service\.prototype\.callHeaders getter/
    );
  });
});
