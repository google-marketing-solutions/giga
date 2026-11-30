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

import Ajv from 'ajv';
import { fetchJson, getGcpProjectDetails } from './util';

const ajv = new Ajv();

/**
 * Returns the GCP project ID.
 * @returns {string}
 */
export const getGcpProjectId = () => getGcpProjectDetails().projectId;

/**
 * Adds authentication to a request.
 * Additionaly stringifies the payload and sets the content type to application/json.
 * @param {Object} params - The request parameters.
 * @param {string} payloadKey - The key for the payload.
 * @returns {Object} The request parameters with authentication added.
 */
const addAuth = (params, payloadKey = 'payload') =>
  Object.assign(
    { [payloadKey]: JSON.stringify(params) },
    {
      method: 'POST',
      contentType: 'application/json',
      muteHttpExceptions: true,
      headers: {
        Authorization: `Bearer ${ScriptApp.getOAuthToken()}`,
      },
    }
  );

/**
 * Configuration for the Gemini API.
 * @param {string} projectId - The GCP project ID.
 * @param {string} modelId - The Gemini model ID.
 * @param {string} location - The location for the model.
 * @param {number} maxOutputTokens - The maximum number of output tokens.
 * @param {string} responseType - The response type.
 * @param {ResponseSchema} responseSchema - The response schema.
 * @param {boolean} enableGoogleSearch - Whether to enable Google search for grounding.
 */
export interface GeminiConfig {
  projectId: string;
  modelId: string;
  imageModelId?: string;
  insightsModelId?: string;
  location?: string;
  maxOutputTokens?: number;
  responseType?: string;
  responseSchema?: ResponseSchema;
  enableGoogleSearch?: boolean;
  tools?: unknown[];
}

/**
 * Message for chat history.
 */
export interface Message {
  role: 'user' | 'model' | 'system';
  parts: { text: string }[];
  isReport?: boolean;
}

/**
 * Configuration for the response schema.
 * @param {string} type - The type of the response.
 * @param {string} format - The format of the response.
 * @param {string} description - The description of the response.
 * @param {boolean} nullable - Whether the response can be null.
 * @param {ResponseSchema} items - The items of the response.
 * @param {string[]} enum - The enum of the response.
 * @param {{ [key: string]: ResponseSchema }} properties - The properties of the response.
 * @param {string[]} required - The required properties of the response.
 */
export interface ResponseSchema {
  type: string;
  format?: string;
  description?: string;
  nullable?: boolean;
  items?: ResponseSchema;
  enum?: string[];
  properties?: { [key: string]: ResponseSchema };
  required?: string[];
}

/**
 * @param {GeminiConfig} config
 * @param {Function} jsonFetcher - The function to fetch JSON.
 */
export const gemini =
  (config: GeminiConfig, jsonFetcher = fetchJson) =>
  prompt => {
    const isGroundingWithJson =
      config.enableGoogleSearch && config.responseType === 'application/json';

    const effectiveConfig = { ...config };
    let effectivePrompt = prompt;

    // Google Search Grounding is currently incompatible with responseMimeType: 'application/json' and responseSchema
    // See: https://cloud.google.com/vertex-ai/generative-ai/docs/multimodal/grounding-search
    if (isGroundingWithJson) {
      // Thus changing to text/plain and on unsuccesfull JSON parsing re-generating with JSON-response mode.
      effectiveConfig.responseType = 'text/plain';
      delete effectiveConfig.responseSchema;
      const schemaString = config.responseSchema
        ? JSON.stringify(config.responseSchema, null, 2)
        : '';
      const instruction = `\n\nImportant:
       - Output only the raw JSON string. Do not include markdown formatting (e.g. \`\`\`json) or any other text.
      ${schemaString ? `\n - Adhere to the following OpenAPI Schema Object definition: ${schemaString}` : ''}`;

      if (Array.isArray(effectivePrompt)) {
        effectivePrompt = [
          ...effectivePrompt,
          {
            role: 'user',
            parts: [{ text: instruction }],
          },
        ];
      } else {
        effectivePrompt += instruction;
      }
    }

    const [url, options] = getGeminiRequest(
      effectiveConfig,
      effectivePrompt,
      effectiveConfig.enableGoogleSearch
    );
    console.log(effectivePrompt);
    const res = jsonFetcher(url, options);

    const functionCall = res.candidates?.[0]?.content?.parts?.[0]?.functionCall;
    if (functionCall) {
      return { functionCall };
    }

    const responseText = res.candidates?.[0]?.content?.parts?.[0]?.text;

    if (config.responseType === 'application/json') {
      try {
        console.log(`trying to parse ${responseText}`);
        let textToParse = responseText;
        if (textToParse.startsWith('```json')) {
          textToParse = textToParse
            .replace(/^```json\s*/, '')
            .replace(/\s*```$/, '');
        }
        const parsed = JSON.parse(textToParse);
        if (config.responseSchema) {
          const validate = ajv.compile(config.responseSchema);
          if (!validate(parsed)) {
            throw new Error(
              `JSON Validation failed: ${ajv.errorsText(validate.errors)}`
            );
          }
        }
        return parsed;
      } catch (e) {
        // Since the response is not valid JSON (e.g. ```json was added and/or intro text "Here is your JSON: ...")
        // We run Gemini a second time without grounding to extract the JSON from the already grounded response
        if (isGroundingWithJson && responseText) {
          console.log(
            `Response did not provide valid JSON, re-generating with JSON-response mode now. Full response is:\n${responseText}\n\n`
          );
          const extractionConfig = { ...config, enableGoogleSearch: false };
          return gemini(
            extractionConfig,
            jsonFetcher
          )(`Extract valid JSON from this text response:\n\n${responseText}`);
        }
        console.log(`Error while parsing JSON. Text:\n${responseText}`);
        console.log(JSON.stringify(res, null, 2));
        throw e;
      }
    }

    return responseText;
  };

// Supported thinking levels for Gemini 3+ models (MINIMAL is not supported on
// gemini-3.8-flash or gemini-3.1-pro-preview).
type ThinkingLevel = 'LOW' | 'MEDIUM' | 'HIGH';

// Gemini 3+ models accept thinkingLevel, while Gemini 2.5 models accept
// thinkingBudget; the two fields are mutually exclusive in Vertex AI.
type ThinkingConfig =
  | { thinkingLevel: ThinkingLevel }
  | { thinkingBudget: number };

// Keep reasoning bounded to avoid MAX_TOKENS errors on large responses.
const DEFAULT_THINKING_LEVEL: ThinkingLevel = 'LOW';
const LEGACY_THINKING_BUDGET = 1024;
// Matches Gemini 3.x and newer model IDs (e.g. gemini-3.8-flash,
// gemini-3.1-pro-preview).
const GEMINI_THINKING_LEVEL_MODEL_REGEX = /^gemini-([3-9]|\d{2,})[.-]/;

/**
 * Returns the model-appropriate thinkingConfig for Vertex AI generateContent.
 * Gemini 3+ models (including gemini-3.8-flash) use thinkingLevel instead of
 * the deprecated thinkingBudget (which causes 400 INVALID_ARGUMENT errors),
 * while Gemini 2.5 models still require thinkingBudget.
 */
const getThinkingConfig = (modelId: string): ThinkingConfig =>
  GEMINI_THINKING_LEVEL_MODEL_REGEX.test(modelId ?? '')
    ? { thinkingLevel: DEFAULT_THINKING_LEVEL }
    : { thinkingBudget: LEGACY_THINKING_BUDGET };

/**
 * @param {GeminiConfig} config
 * @param {string|Message[]} prompt
 * @param {boolean} enableGoogleSearch
 * @param {string} payloadKey
 */
const getGeminiRequest = (
  config: GeminiConfig,
  prompt,
  enableGoogleSearch = false,
  payloadKey = 'payload'
) => {
  const location = config.location || 'us-central1';
  const baseUrl = `https://aiplatform.googleapis.com/v1/projects/${config.projectId}/locations/${location}/publishers/google/models/${config.modelId}`;

  const safetySettings = [
    {
      category: 'HARM_CATEGORY_DANGEROUS_CONTENT',
      threshold: 'BLOCK_ONLY_HIGH',
    },
    {
      category: 'HARM_CATEGORY_HARASSMENT',
      threshold: 'BLOCK_ONLY_HIGH',
    },
    {
      category: 'HARM_CATEGORY_HATE_SPEECH',
      threshold: 'BLOCK_ONLY_HIGH',
    },
    {
      category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT',
      threshold: 'BLOCK_ONLY_HIGH',
    },
  ];

  const request = {
    contents: Array.isArray(prompt)
      ? prompt
      : [
          {
            role: 'user',
            parts: [{ text: prompt }],
          },
        ],
    // see https://cloud.google.com/vertex-ai/generative-ai/docs/model-reference/inference#generationconfig
    generation_config: {
      max_output_tokens: config.maxOutputTokens,
      response_mime_type: config.responseType,
      response_schema: config.responseSchema,
      // Use thinkingLevel for Gemini 3+ models (including gemini-3.8-flash)
      // and thinkingBudget for legacy Gemini 2.5 models.
      thinkingConfig: getThinkingConfig(config.modelId),
    },
    tools: config.tools
      ? config.tools
      : enableGoogleSearch
        ? [{ googleSearch: {} }]
        : [],
  };

  return [
    `${baseUrl}:generateContent`,
    addAuth({ ...request, safetySettings }, payloadKey),
  ];
};

/**
 * Call Vertex AI Gemini to generate an image.
 */
export const generateImage = (
  prompt: string,
  config: GeminiConfig,
  jsonFetcher = fetchJson
) => {
  const location = config.location || 'global';
  const imageModel = config.imageModelId || 'gemini-3.1-flash-image-preview';
  const baseUrl = `https://aiplatform.googleapis.com/v1/projects/${config.projectId}/locations/${location}/publishers/google/models/${imageModel}:generateContent`;

  const request = {
    contents: [
      {
        role: 'user',
        parts: [{ text: prompt }],
      },
    ],
  };

  const options = addAuth(request, 'payload');
  const res = jsonFetcher(baseUrl, options);

  // The response may contain multiple parts,
  // we look for the first one that contains image data
  const parts = res.candidates?.[0]?.content?.parts || [];
  const imagePart =
    parts.find(
      part =>
        part.inlineData &&
        !part.thoughtSignature &&
        !part.thought &&
        part.inlineData.mimeType?.startsWith('image/')
    ) ||
    parts.find(
      part => part.inlineData && part.inlineData.mimeType?.startsWith('image/')
    );

  return imagePart?.inlineData?.data;
};
