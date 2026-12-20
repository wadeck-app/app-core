export interface HttpActionDescriptor {
  specKeys: readonly string[];
  access: 'read' | 'write';
  validate(name: string, spec: Readonly<Record<string, unknown>>, actionNames: readonly string[]): Array<{ message: string; severity?: 'error' | 'warning' }>;
}
export declare function splitMethod(url: string): { method: string | undefined; target: string };
export declare const HTTP_ACTION: HttpActionDescriptor;
export declare const GET_ACTION: HttpActionDescriptor;
