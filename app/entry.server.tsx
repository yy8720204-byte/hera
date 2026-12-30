import type { AppLoadContext, EntryContext } from '@remix-run/node';
import { createReadableStreamFromReadable } from '@remix-run/node';
import { RemixServer } from '@remix-run/react';
import { isbot } from 'isbot';
import { PassThrough } from 'node:stream';
import { renderToPipeableStream } from 'react-dom/server';
import { renderHeadToString } from 'remix-island';
import { Head } from './root';
import { themeStore } from '~/lib/stores/theme';

/*
 * Load `.env` into process.env when running on Node >= 20.12 (real environment variables win).
 * This keeps `pnpm dev`, `pnpm start` and tests consistent without an extra dotenv dependency.
 */
const loadEnvFile = (process as typeof process & { loadEnvFile?: (path?: string) => void }).loadEnvFile;

if (typeof loadEnvFile === 'function') {
  try {
    loadEnvFile.call(process);
  } catch {
    // No .env file present (env vars may be provided by the host instead).
  }
}

const ABORT_DELAY = 10_000;

export default async function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  remixContext: EntryContext,
  _loadContext: AppLoadContext,
) {
  const isBot = isbot(request.headers.get('user-agent') || '');
  const readyEvent = isBot ? 'onAllReady' : 'onShellReady';

  const body = await new Promise<PassThrough>((resolve, reject) => {
    let shellSent = false;
    let settled = false;
    const appStream = new PassThrough();
    const output = new PassThrough();

    const { pipe, abort } = renderToPipeableStream(<RemixServer context={remixContext} url={request.url} />, {
      [readyEvent]() {
        shellSent = true;

        /*
         * remix-island renders the head with a second RemixServer pass. With single fetch,
         * `serverHandoffStream` can only be read once (the main render already locked it),
         * so strip it for the head-only render.
         */
        const headContext = { ...remixContext, serverHandoffStream: undefined } as unknown as EntryContext;
        const head = renderHeadToString({ request, remixContext: headContext, Head });

        output.write(
          `<!DOCTYPE html><html lang="en" data-theme="${themeStore.value}"><head>${head}</head><body><div id="root" class="w-full h-full">`,
        );

        appStream.on('data', (chunk: Buffer | string) => {
          output.write(chunk);
        });
        appStream.on('end', () => {
          output.end('</div></body></html>');
        });

        pipe(appStream);

        if (!settled) {
          settled = true;
          resolve(output);
        }
      },
      onShellError(error: unknown) {
        console.error(error);

        if (!settled) {
          settled = true;
          reject(error);
        }
      },
      onError(error: unknown) {
        console.error(error);
        responseStatusCode = 500;

        if (!shellSent && !settled) {
          settled = true;
          reject(error);
        }
      },
    });

    setTimeout(abort, ABORT_DELAY);
  });

  responseHeaders.set('Content-Type', 'text/html; charset=utf-8');
  responseHeaders.set('Cross-Origin-Embedder-Policy', 'require-corp');
  responseHeaders.set('Cross-Origin-Opener-Policy', 'same-origin');
  responseHeaders.set('Cross-Origin-Resource-Policy', 'cross-origin');

  if (request.method === 'HEAD') {
    body.destroy();

    return new Response(null, { headers: responseHeaders, status: responseStatusCode });
  }

  return new Response(createReadableStreamFromReadable(body), {
    headers: responseHeaders,
    status: responseStatusCode,
  });
}
