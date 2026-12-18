import { AsyncLocalStorage } from "async_hooks";

type ConnectionContext = {
  baseUrl: string;
};

const connectionScopeContext = new AsyncLocalStorage<ConnectionContext>();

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
