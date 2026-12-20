import type { AtRule, Rule, PluginCreator } from 'postcss';

export declare const TIER_LAYERS: string[];
export declare function tierOfRule(rule: Pick<Rule, 'selector'>, parents: AtRule[]): string;
export declare function layerRoot<T extends import('postcss').Root>(root: T, sublayer?: string): T;
export declare function layerByTier(css: string, from?: string, sublayer?: string): string;
export declare const tiersPlugin: PluginCreator<void>;
