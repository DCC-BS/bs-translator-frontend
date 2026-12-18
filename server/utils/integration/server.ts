import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
    normalizeLanguage,
    TARGET_LANGUAGES,
    TranslationFailedError,
    translateText,
} from "./translate";
import {
    MCP_APP_MIME_TYPE,
    TRANSLATION_CARD_HTML,
    TRANSLATION_CARD_URI,
} from "./translationCard";

/** Longest text one call translates; longer documents belong in the app itself. */
export const MAX_TEXT_LENGTH = 20_000;

export type IntegrationContext = {
    /** Public URL of this app, used for the "open in the translator" link. */
    appUrl: string;
};

const TRANSLATE_DESCRIPTION = [
    "Übersetzt einen Text mit dem BS Übersetzer der Verwaltung Basel-Stadt (Datenschutz: die Texte bleiben in der kantonalen Infrastruktur).",
    "Nutze das Werkzeug immer, wenn die Person einen Text übersetzen lassen will, statt selbst zu übersetzen.",
    "Das Ergebnis zeigt die App der Person als Karte mit Kopieren-Knopf an: Gib die Übersetzung danach nicht noch einmal vollständig aus, sondern bestätige kurz oder biete eine Anpassung an (Ton, Fachgebiet).",
    "Fehlt die Zielsprache, frag nach. Bei «Englisch» ohne weitere Angabe nimm en-us.",
].join(" ");

/**
 * One MCP server per request (the endpoint is stateless): the translate tool and the
 * result card it points at. Add a tool by registering it here; the HTTP side stays as is.
 */
export function createIntegrationServer(
    context: IntegrationContext,
): McpServer {
    const server = new McpServer(
        { name: "bs-translator", version: "1.0.0" },
        {
            instructions:
                "BS Übersetzer: übersetzt Texte in über 50 Sprachen für die Verwaltung des Kantons Basel-Stadt.",
        },
    );

    server.registerResource(
        "translation-card",
        TRANSLATION_CARD_URI,
        {
            title: "Übersetzung",
            description: "Karte mit dem übersetzten Text",
            mimeType: MCP_APP_MIME_TYPE,
        },
        async (uri) => ({
            contents: [
                {
                    uri: uri.href,
                    mimeType: MCP_APP_MIME_TYPE,
                    text: TRANSLATION_CARD_HTML,
                    // No network access at all: the card needs none.
                    _meta: { ui: { csp: {}, prefersBorder: false } },
                },
            ],
        }),
    );

    server.registerTool(
        "translate_text",
        {
            title: "Text übersetzen",
            description: TRANSLATE_DESCRIPTION,
            inputSchema: {
                text: z
                    .string()
                    .min(1)
                    .max(MAX_TEXT_LENGTH)
                    .describe(
                        "Der Text, der übersetzt werden soll, unverändert.",
                    ),
                target_language: z
                    .string()
                    .describe(
                        `Zielsprache als Code. Gängig: de, en-us, en-gb, fr, it, es, pt, sq, tr, ar, uk, ru. Alle: ${TARGET_LANGUAGES.join(", ")}.`,
                    ),
                source_language: z
                    .string()
                    .optional()
                    .describe(
                        "Ausgangssprache als Code. Weglassen, wenn sie nicht genannt ist: sie wird erkannt.",
                    ),
                tone: z
                    .string()
                    .optional()
                    .describe(
                        "Gewünschter Ton, z. B. «formell» oder «einfache Sprache». Weglassen, um den Ton des Originals zu behalten.",
                    ),
                context: z
                    .string()
                    .optional()
                    .describe(
                        "Hintergrund, der die Übersetzung verbessert, z. B. «Brief an eine Schulleitung».",
                    ),
            },
            annotations: {
                readOnlyHint: true,
                openWorldHint: false,
            },
            _meta: { ui: { resourceUri: TRANSLATION_CARD_URI } },
        },
        async (args, extra) => {
            const target = normalizeLanguage(args.target_language);
            if (!target) {
                return toolError(
                    `Die Zielsprache «${args.target_language}» kennt der Übersetzer nicht. Mögliche Codes: ${TARGET_LANGUAGES.join(", ")}.`,
                );
            }
            const source = args.source_language
                ? normalizeLanguage(args.source_language)
                : undefined;
            if (args.source_language && !source) {
                return toolError(
                    `Die Ausgangssprache «${args.source_language}» kennt der Übersetzer nicht. Mögliche Codes: ${TARGET_LANGUAGES.join(", ")}.`,
                );
            }

            try {
                const translation = await translateText(
                    {
                        text: args.text,
                        targetLanguage: target,
                        sourceLanguage: source,
                        tone: args.tone,
                        context: args.context,
                    },
                    { signal: extra.signal },
                );
                const payload = {
                    translation,
                    source_language: source ?? null,
                    target_language: target,
                    app_url: context.appUrl,
                };
                // The text block repeats the structured content: Open WebUI then shows
                // the model one copy instead of two.
                return {
                    content: [{ type: "text", text: JSON.stringify(payload) }],
                    structuredContent: payload,
                };
            } catch (error) {
                if (error instanceof TranslationFailedError) {
                    return toolError(error.message);
                }
                return toolError(
                    "Der Übersetzer ist gerade nicht erreichbar. Bitte später erneut versuchen.",
                );
            }
        },
    );

    return server;
}

function toolError(message: string) {
    return {
        isError: true as const,
        content: [{ type: "text" as const, text: message }],
    };
}
