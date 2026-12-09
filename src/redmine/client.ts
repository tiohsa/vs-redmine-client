import { RedmineHttpError } from "./httpError";
import * as https from "https";
import * as http from "http";
import { getBaseUrl, getIgnoreSSLErrors, getRequestTimeoutMs } from "../config/settings";
import { resolveApiKeyForScope } from "../config/apiKeyStore";
import { AsyncLocalStorage } from "async_hooks";
import * as vscode from "vscode";

type HttpMethod = "GET" | "POST" | "PUT" | "DELETE";
type FetchBody = string | Uint8Array;

type ConnectionContext = {
  baseUrl: string;
};

export type QueryParams = Record<string, string | number | boolean | readonly (string | number)[] | undefined>;
const connectionScopeContext = new AsyncLocalStorage<ConnectionContext>();
// JSON/text API の応答を制限する。添付ファイルの送信サイズには適用しない。
const MAX_RESPONSE_BYTES = 10 * 1024 * 1024;

export const runWithConnectionScope = <T>(
  connectionScope: string,
  operation: () => Promise<T>,
): Promise<T> => connectionScopeContext.run(
  {
    baseUrl: connectionScope,
  },
  operation,
);

export const getScopedBaseUrl = (): string | undefined => connectionScopeContext.getStore()?.baseUrl;

export interface RequestOptions {
  method: HttpMethod;
  path: string;
  query?: QueryParams;
  body?: unknown;
  headers?: Record<string, string>;
  contentType?: string;
}

export const normalizeBaseUrl = (rawBaseUrl: string): string => {
  try {
    const url = new URL(rawBaseUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("Base URL must start with http:// or https://");
    }
    url.hash = "";
    url.search = "";
    if (!url.pathname.endsWith("/")) {
      url.pathname = `${url.pathname}/`;
    }
    return url.toString();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid base URL.";
    throw new Error(
      `Invalid Redmine base URL. Use http:// or https:// and remove spaces. (${message})`,
    );
  }
};

const ensureConfig = async (): Promise<{ baseUrl: string; apiKey: string }> => {
  const context = connectionScopeContext.getStore();
  const baseUrl = context?.baseUrl ?? getBaseUrl();
  if (!baseUrl) {
    throw new Error("Missing Redmine base URL configuration.");
  }
  const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
  assertSecureUrl(normalizedBaseUrl);
  const apiKey = await resolveApiKeyForScope(normalizedBaseUrl);
  if (!apiKey) {
    throw new Error("Missing Redmine API key configuration.");
  }
  return { baseUrl: normalizedBaseUrl, apiKey };
};

const assertSecureUrl = (urlString: string): void => {
  const url = new URL(urlString);
  if (url.protocol !== "https:" && !(url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) {
    throw new Error(vscode.l10n.t("Redmine must use HTTPS because the API key is sent with every request."));
  }
};

export const buildUrl = (baseUrl: string, path: string, query?: QueryParams): string => {
  const url = new URL(path.replace(/^\/+/, ""), normalizeBaseUrl(baseUrl));
  if (query) {
    Object.entries(query).forEach(([key, value]) => {
      if (value === undefined) {
        return;
      }
      if (Array.isArray(value)) {
        value.forEach((item) => {
          url.searchParams.append(key, String(item));
        });
        return;
      }
      url.searchParams.set(key, String(value));
    });
  }
  return url.toString();
};

const buildHeaders = (apiKey: string, headers?: Record<string, string>): Record<string, string> => {
  return {
    "X-Redmine-API-Key": apiKey,
    ...headers,
  };
};

const performRequest = (
  urlStr: string,
  options: RequestOptions,
  headers: Record<string, string>,
): Promise<{ statusCode: number; statusText: string; body: string }> => {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const isHttps = url.protocol === "https:";
    const requestModule = isHttps ? https : http;
    const ignoreSSL = getIgnoreSSLErrors();

    const contentType = options.contentType ?? "application/json";
    let bodyContent: string | Uint8Array | undefined;

    if (options.body !== undefined) {
      headers["Content-Type"] = contentType;
      bodyContent =
        contentType === "application/json"
          ? JSON.stringify(options.body)
          : (options.body as FetchBody);
      headers["Content-Length"] = String(Buffer.byteLength(bodyContent));
    }

    const reqOptions: https.RequestOptions = {
      method: options.method,
      headers: headers,
      rejectUnauthorized: isHttps ? !ignoreSSL : undefined,
    };

    const req = requestModule.request(url, reqOptions, (res) => {
      const chunks: Buffer[] = [];
      let responseBytes = 0;
      let responseFailed = false;
      const failResponse = (error: Error): void => {
        if (responseFailed) { return; }
        responseFailed = true;
        chunks.length = 0;
        reject(error);
        res.destroy();
        req.destroy();
      };
      res.on("error", () => failResponse(new Error(vscode.l10n.t("Redmine response stream failed."))));
      res.on("aborted", () => failResponse(new Error(vscode.l10n.t("Redmine response was interrupted."))));
      res.on("data", (chunk: Buffer) => {
        if (responseFailed) { return; }
        responseBytes += chunk.length;
        if (responseBytes > MAX_RESPONSE_BYTES) {
          failResponse(new Error(vscode.l10n.t("Redmine response exceeded the maximum size of {0} MiB.", 10)));
          return;
        }
        chunks.push(chunk);
      });
      res.on("end", () => {
        if (responseFailed) { return; }
        const buffer = Buffer.concat(chunks);
        resolve({
          statusCode: res.statusCode || 0,
          statusText: res.statusMessage || "",
          body: buffer.toString("utf-8"),
        });
      });
    });

    const timeoutMs = getRequestTimeoutMs();
    req.setTimeout(timeoutMs);

    req.on("error", (err) => {
      reject(new Error(`Network request failed: ${err.message}`));
    });

    req.on("timeout", () => {
      req.destroy();
      reject(new Error(`Request timed out after ${timeoutMs}ms`));
    });

    if (bodyContent !== undefined) {
      req.write(bodyContent);
    }

    req.end();
  });
};

export const requestJson = async <T>(options: RequestOptions): Promise<T> => {
  const { baseUrl, apiKey } = await ensureConfig();
  const url = buildUrl(baseUrl, options.path, options.query);
  assertSecureUrl(url);
  if (new URL(url).origin !== new URL(baseUrl).origin) {
    throw new Error(vscode.l10n.t("Redmine request URL must belong to the configured connection."));
  }
  const headers = buildHeaders(apiKey, options.headers);

  const response = await performRequest(url, options, headers);

  if (response.statusCode < 200 || response.statusCode >= 300) {
    throw new RedmineHttpError(
      response.statusCode,
      `Redmine request failed (${response.statusCode}): ${response.body || response.statusText}`,
    );
  }

  if (!response.body) {
    return {} as T;
  }

  try {
    return JSON.parse(response.body) as T;
  } catch (error) {
    throw new Error(
      `Redmine response was not valid JSON. (${(error as Error).message})`,
    );
  }
};

export const requestText = async (options: RequestOptions): Promise<string> => {
  const { baseUrl, apiKey } = await ensureConfig();
  const url = buildUrl(baseUrl, options.path, options.query);
  assertSecureUrl(url);
  if (new URL(url).origin !== new URL(baseUrl).origin) {
    throw new Error(vscode.l10n.t("Redmine request URL must belong to the configured connection."));
  }
  const headers = buildHeaders(apiKey, options.headers);
  const contentType = options.contentType ?? "text/plain";

  // Override content type for text request if body is present
  const textOptions = { ...options, contentType };

  const response = await performRequest(url, textOptions, headers);

  if (response.statusCode < 200 || response.statusCode >= 300) {
    throw new RedmineHttpError(
      response.statusCode,
      `Redmine request failed (${response.statusCode}): ${response.body || response.statusText}`,
    );
  }

  return response.body;
};
