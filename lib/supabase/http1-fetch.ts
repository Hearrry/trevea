import http from 'node:http';
import https from 'node:https';

const httpsAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 8,
  keepAliveMsecs: 15_000,
});

const httpAgent = new http.Agent({
  keepAlive: true,
  maxSockets: 8,
});

async function serializeBody(body: BodyInit | null | undefined): Promise<Buffer | undefined> {
  if (body === null || body === undefined) return undefined;
  if (typeof body === 'string') return Buffer.from(body, 'utf8');
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof ArrayBuffer) return Buffer.from(body);
  if (ArrayBuffer.isView(body)) {
    return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  }
  if (typeof (body as Blob).arrayBuffer === 'function') {
    return Buffer.from(await (body as Blob).arrayBuffer());
  }
  // Fallback for FormData / ReadableStream via Request
  const tmpReq = new Request('http://localhost', { method: 'POST', body });
  return Buffer.from(await tmpReq.arrayBuffer());
}

function normalizeHeaders(initHeaders?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!initHeaders) return out;
  const h = new Headers(initHeaders);
  h.forEach((value, key) => {
    // Strip connection-specific headers disallowed or managed by http.Agent
    if (key.toLowerCase() === 'connection') return;
    out[key] = value;
  });
  return out;
}

function doRequestOnce(
  urlStr: string,
  method: string,
  headers: Record<string, string>,
  bodyBuf: Buffer | undefined,
  redirectCount = 0
): Promise<Response> {
  return new Promise((resolve, reject) => {
    let parsed: URL;
    try {
      parsed = new URL(urlStr);
    } catch (e) {
      reject(e);
      return;
    }

    const isHttps = parsed.protocol === 'https:';
    const transport = isHttps ? https : http;
    const reqHeaders: Record<string, string> = { ...headers };
    if (bodyBuf !== undefined && !('content-length' in reqHeaders) && !('Content-Length' in reqHeaders)) {
      reqHeaders['content-length'] = String(bodyBuf.byteLength);
    }

    const req = transport.request(
      parsed,
      {
        method,
        headers: reqHeaders,
        agent: isHttps ? httpsAgent : httpAgent,
        timeout: 60_000,
      },
      (res) => {
        const status = res.statusCode ?? 500;
        const location = res.headers.location;

        if (
          location &&
          [301, 302, 303, 307, 308].includes(status) &&
          redirectCount < 5
        ) {
          res.resume();
          const nextUrl = new URL(location, parsed).toString();
          const nextMethod = status === 303 ? 'GET' : method;
          const nextBody = status === 303 ? undefined : bodyBuf;
          doRequestOnce(nextUrl, nextMethod, headers, nextBody, redirectCount + 1)
            .then(resolve)
            .catch(reject);
          return;
        }

        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        res.on('end', () => {
          const fullBuf = Buffer.concat(chunks);
          const respHeaders = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (v === undefined) continue;
            if (Array.isArray(v)) {
              for (const item of v) respHeaders.append(k, item);
            } else {
              respHeaders.set(k, v);
            }
          }

          const nullBodyStatus = status === 204 || status === 205 || status === 304 || method === 'HEAD';
          resolve(
            new Response(nullBodyStatus ? null : fullBuf, {
              status,
              statusText: res.statusMessage ?? '',
              headers: respHeaders,
            })
          );
        });
        res.on('error', reject);
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error(`HTTP/1.1 request timeout for ${parsed.hostname}`));
    });
    req.on('error', reject);

    if (bodyBuf !== undefined && bodyBuf.byteLength > 0) {
      req.write(bodyBuf);
    }
    req.end();
  });
}

/**
 * Pure HTTP/1.1 `fetch`-compatible client backed by `node:https`.
 * Completely avoids Node `undici` HTTP/2 stream errors (`NGHTTP2_ENHANCE_YOUR_CALM` /
 * `ERR_HTTP2_STREAM_ERROR`) when communicating with Cloudflare-fronted APIs
 * like Supabase on Windows & high-latency networks.
 */
export async function http1Fetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const urlStr =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

  const method = (
    init?.method ||
    (typeof input === 'object' && 'method' in input ? input.method : 'GET') ||
    'GET'
  ).toUpperCase();

  const mergedHeaders = normalizeHeaders(
    init?.headers ||
      (typeof input === 'object' && 'headers' in input ? input.headers : undefined)
  );

  const bodyBuf = await serializeBody(init?.body);

  try {
    return await doRequestOnce(urlStr, method, mergedHeaders, bodyBuf);
  } catch (err: any) {
    // Retry once on transient keep-alive socket reset
    const code = err?.code || '';
    if (
      code === 'ECONNRESET' ||
      code === 'EPIPE' ||
      String(err?.message).includes('socket hang up')
    ) {
      return doRequestOnce(urlStr, method, mergedHeaders, bodyBuf);
    }
    throw err;
  }
}

/**
 * Zero-dependency WebSocket transport placeholder for server-side Supabase
 * clients (`admin.ts` / `server.ts`). Server routes only use HTTP REST/Storage/Auth
 * (never Realtime WebSockets), and passing a constructor prevents `@supabase/realtime-js`
 * from throwing on Node < 22 without requiring the external `ws` package.
 */
class ServerNoopWebSocket {
  readyState = 3; // CLOSED
  close() {}
  send() {}
  addEventListener() {}
  removeEventListener() {}
}

export const serverWsTransport: typeof globalThis.WebSocket =
  typeof globalThis.WebSocket !== 'undefined'
    ? globalThis.WebSocket
    : (ServerNoopWebSocket as unknown as typeof globalThis.WebSocket);

