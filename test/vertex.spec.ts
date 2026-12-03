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

import { getThinkingConfig } from '../src/vertex';

describe('getThinkingConfig', () => {
  it.each([
    'gemini-3.8-flash',
    'gemini-3.1-pro-preview',
    'gemini-3-flash-preview',
    'gemini-3.1-flash-lite-preview',
    '  GEMINI-3.8-FLASH  ',
  ])('returns thinkingLevel for Gemini 3+ model %j', modelId => {
    expect(getThinkingConfig(modelId)).toEqual({ thinkingLevel: 'LOW' });
  });

  it.each(['gemini-2.5-pro', '', '   ', undefined])(
    'returns thinkingBudget for legacy or empty model %j',
    modelId => {
      expect(getThinkingConfig(modelId)).toEqual({ thinkingBudget: 1024 });
    }
  );
});
