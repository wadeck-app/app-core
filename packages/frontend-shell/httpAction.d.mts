export interface HttpActionDescriptor {
  specKeys: readonly string[];
  access: 'read' | 'write';
  validate(name: string, spec: Readonly<Record<string, unknown>>, actionNames: readonly string[]): Array<{ message: string; severity?: 'error' | 'warning' }>;
  typeOf(name: string, spec: Readonly<Record<string, unknown>>): { body?: { typeExpr: string; imports?: readonly string[] }; response?: { typeExpr: string; imports?: readonly string[] } };
}
export declare function splitMethod(url: string): { method: string | undefined; target: string };
export declare const HTTP_ACTION: HttpActionDescriptor;
export declare const GET_ACTION: HttpActionDescriptor;
export declare const NAVIGATE_ACTION: HttpActionDescriptor;
export declare function isAppPath(to: string): boolean;
