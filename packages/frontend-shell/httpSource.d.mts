export declare const HTTP_SOURCE_KEYS: readonly string[];
export declare function parseDurationMs(text: string): number | undefined;
export declare function buildHttpUrl(url: string, params: Readonly<Record<string, string>>): { ok: true; url: string } | { ok: false; missing: string[] };
export declare function validateHttpSource(name: string, spec: Readonly<Record<string, unknown>>): Array<{ message: string; severity?: 'error' | 'warning' }>;
export declare function httpSourceTypeOf(name: string, spec: Readonly<Record<string, unknown>>): { typeExpr: string; imports?: readonly string[] };
