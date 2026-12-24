import { type LanguageCode, languageMap } from "~/models/languages";
import { isConcreteLanguage } from "~/utils/language";

/** Longest text a link may prefill; the same text goes through the usual translate path. */
export const DEEP_LINK_MAX_TEXT_LENGTH = 10_000;

export type DeepLink = {
    text?: string;
    source?: LanguageCode;
    target?: LanguageCode;
};

type Query = Record<string, unknown>;

function single(value: unknown): string | undefined {
    const first = Array.isArray(value) ? value[0] : value;
    return typeof first === "string" && first !== "" ? first : undefined;
}

/**
 * Reads `?text=…&source=…&target=…` (a link from another app or from an AI assistant).
 * Unknown language codes are dropped, so a bad link falls back to the user's own settings.
 * Returns undefined when the query carries nothing usable.
 */
export function parseDeepLink(query: Query): DeepLink | undefined {
    const text = single(query.text)?.slice(0, DEEP_LINK_MAX_TEXT_LENGTH);
    const sourceCode = single(query.source)?.toLowerCase();
    const targetCode = single(query.target)?.toLowerCase();

    const source =
        sourceCode && Object.hasOwn(languageMap, sourceCode)
            ? (sourceCode as LanguageCode)
            : undefined;
    const target =
        targetCode && isConcreteLanguage(targetCode)
            ? (targetCode as LanguageCode)
            : undefined;

    if (!text && !source && !target) {
        return undefined;
    }
    return { text, source, target };
}
