import { languageMap } from "../../../app/models/languages";
import { backendFetch } from "../backendFetch";

/** Separates the translation from the error object the backend appends to a broken stream. */
const STREAM_ERROR_MARKER = "\u001e";

/** Client id the backend logs usage under; the integration has no browser to take one from. */
const INTEGRATION_CLIENT_ID = "mcp-integration";

/** Language codes the translator offers as a target (everything but "auto"). */
export const TARGET_LANGUAGES = Object.keys(languageMap).filter(
    (code) => code !== "auto",
) as [string, ...string[]];

const LANGUAGE_ALIASES: Record<string, string> = {
    en: "en-us",
    "en-ch": "en-gb",
    "de-ch": "de",
    "de-de": "de",
    "fr-ch": "fr",
    "it-ch": "it",
    no: "no",
    nb: "no",
};

/** Maps what a model may pass (`EN`, `en_US`, `de-CH`) to a code the translator knows, or undefined. */
export function normalizeLanguage(
    value: string | undefined,
): string | undefined {
    if (!value) {
        return undefined;
    }
    const code = value.trim().toLowerCase().replace("_", "-");
    const aliased = LANGUAGE_ALIASES[code] ?? code;
    return aliased in languageMap && aliased !== "auto" ? aliased : undefined;
}

export type TranslateArguments = {
    text: string;
    targetLanguage: string;
    sourceLanguage?: string;
    domain?: string;
    tone?: string;
    glossary?: string;
    context?: string;
};

export class TranslationFailedError extends Error {}

export type LanguageDetection = {
    /** A code of the translator's language list. */
    language: string;
    /** 0 to 1. */
    confidence: number;
};

/**
 * DUMMY=false reaches the config as the string "false", which is truthy: only true and "true" switch dummy mode on.
 */
function usesDummyData(): boolean {
    const flag: unknown = useRuntimeConfig().public.useDummyData;
    return flag === true || flag === "true";
}

/** Which language a text is written in, as the translator's own detection sees it. */
export async function detectLanguage(
    text: string,
    options: { signal?: AbortSignal } = {},
): Promise<LanguageDetection> {
    const config = useRuntimeConfig();

    if (usesDummyData()) {
        return { language: "de", confidence: 0.99 };
    }

    const response = await backendFetch(
        `${config.apiUrl}/translation/detect-language`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Client-Id": INTEGRATION_CLIENT_ID,
            },
            body: JSON.stringify({ text }),
            signal: options.signal,
        },
    );
    if (!response.ok) {
        // An unread body keeps the connection busy.
        await response.body?.cancel();
        throw new TranslationFailedError(
            `Der Übersetzer antwortete mit Status ${response.status}.`,
        );
    }
    const result = (await response.json().catch(() => undefined)) as
        | { language?: unknown; confidence?: unknown }
        | undefined;
    if (typeof result?.language !== "string") {
        throw new TranslationFailedError(
            "Die Sprache konnte nicht erkannt werden.",
        );
    }
    return {
        language: result.language,
        confidence:
            typeof result.confidence === "number" ? result.confidence : 0,
    };
}

/**
 * Translates `text` through the translator backend and returns the finished text.
 * The backend streams plain text; this collects the stream, and turns the
 * error trailer (`U+001E` + JSON) of a stream that broke half way into an error.
 */
export async function translateText(
    args: TranslateArguments,
    options: { signal?: AbortSignal } = {},
): Promise<string> {
    const config = useRuntimeConfig();

    if (usesDummyData()) {
        return `[Dummy] ${args.text}`;
    }

    const body = {
        text: args.text,
        config: {
            target_language: args.targetLanguage,
            ...(args.sourceLanguage && {
                source_language: args.sourceLanguage,
            }),
            ...(args.domain && { domain: args.domain }),
            ...(args.tone && { tone: args.tone }),
            ...(args.glossary && { glossary: args.glossary }),
            ...(args.context && { context: args.context }),
        },
    };

    const response = await backendFetch(`${config.apiUrl}/translation/text`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-Client-Id": INTEGRATION_CLIENT_ID,
        },
        body: JSON.stringify(body),
        signal: options.signal,
    });

    if (!response.ok) {
        // An unread body keeps the connection busy.
        await response.body?.cancel();
        throw new TranslationFailedError(
            `Der Übersetzer antwortete mit Status ${response.status}.`,
        );
    }

    const raw = await response.text();
    const markerAt = raw.indexOf(STREAM_ERROR_MARKER);
    if (markerAt !== -1) {
        throw new TranslationFailedError(
            "Die Übersetzung wurde unterbrochen. Bitte erneut versuchen.",
        );
    }
    return raw;
}
