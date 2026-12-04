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
import commonjs from '@rollup/plugin-commonjs';
import json from '@rollup/plugin-json';
import resolve from '@rollup/plugin-node-resolve';
import cleanup from 'rollup-plugin-cleanup';
import license from 'rollup-plugin-license';
import prettier from 'rollup-plugin-prettier';
import typescript from 'rollup-plugin-typescript2';
import { fileURLToPath } from 'url';

export default [
  {
    input: 'build/src/index.js',
    output: {
      dir: 'dist',
      format: 'esm',
    },
    plugins: [
      resolve({
        browser: true,
        preferBuiltins: false,
      }),
      commonjs(),
      json(),
      cleanup({ comments: 'none', extensions: ['.js'] }),
      license({
        banner: {
          content: {
            file: fileURLToPath(new URL('license-header.txt', import.meta.url)),
          },
        },
      }),
      typescript(),
      prettier({ parser: 'typescript' }),
    ],
    context: 'this',
  },
  {
    input: 'build/gcp/src/lib/metrics.js',
    output: {
      file: 'dist/metrics.html',
      format: 'iife',
      name: 'GigaMetrics',
      banner: '<script>',
      footer: 'Object.assign(window, GigaMetrics);\n</script>',
    },
    plugins: [
      resolve({
        browser: true,
        preferBuiltins: false,
      }),
      cleanup({ comments: 'none', extensions: ['.js'] }),
    ],
  },
];
