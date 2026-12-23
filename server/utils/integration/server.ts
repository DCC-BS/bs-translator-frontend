import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { domains } from "../../../app/models/domain";
import {
    detectLanguage,
    normalizeLanguage,
    TARGET_LANGUAGES,
    TranslationFailedError,
    translateText,
} from "./translate";

/** Longest text one call translates; longer documents belong in the app itself. */
export const MAX_TEXT_LENGTH = 20_000;

export type IntegrationContext = {
    /** Public URL of this app, used for the "open in the translator" link. */
    appUrl: string;
};

/** "Deutsch → Englisch" next to the app name on the card; runs inside the card, not on the server. */
const HEADLINE_SCRIPT = `function headline(data) {
  function languageName(code) {
    if (!code) { return "Automatisch erkannt"; }
    try {
      return new Intl.DisplayNames(["de"], { type: "language" }).of(code) || code;
    } catch (e) {
      return code;
    }
  }
  return languageName(data.source_language) + " → " + languageName(data.target_language);
}`;

const DETECT_DESCRIPTION =
    "Erkennt, in welcher Sprache ein Text geschrieben ist (BS Übersetzer), als Sprachcode mit Sicherheit von 0 bis 1. Nutze es, wenn die Person wissen will, welche Sprache ein Text hat. Zum Übersetzen brauchst du es nicht: translate_text erkennt die Ausgangssprache selbst.";

/** Fields of the translator's domain list the model may name ("None" means no domain). */
const DOMAINS = domains.filter((domain) => domain !== "None") as [
    string,
    ...string[],
];

const TRANSLATE_DESCRIPTION = [
    "Übersetzt einen Text mit dem BS Übersetzer der Verwaltung Basel-Stadt (Datenschutz: die Texte bleiben in der kantonalen Infrastruktur).",
    "Nutze das Werkzeug immer, wenn die Person einen Text übersetzen lassen will, statt selbst zu übersetzen.",
    "Das Ergebnis zeigt die App der Person als Karte mit Kopieren-Knopf an: Gib die Übersetzung danach nicht noch einmal vollständig aus, sondern bestätige kurz oder biete eine Anpassung an (Ton, Fachgebiet).",
    "Fehlt die Zielsprache, frag nach. Bei «Englisch» ohne weitere Angabe nimm en-us. Nenne ein Fachgebiet (domain) und ein Glossar, wenn die Person Fachbegriffe vorgibt.",
].join(" ");

/**
 * One MCP server per request (the endpoint is stateless): the translate tool and the
 * result card it points at. Add a tool by registering it here; the HTTP side stays as is.
 */
export function createIntegrationServer(
    context: IntegrationContext,
): McpServer {
    const server = new McpServer(
        { name: "bs-translator", version: "1.1.0" },
        {
            instructions:
                "BS Übersetzer: übersetzt Texte in über 50 Sprachen für die Verwaltung des Kantons Basel-Stadt.",
        },
    );

    const resourceUri = registerResultCard(server, {
        name: "translation-card",
        uri: "ui://bs-translator/translation-card",
        title: "Übersetzung",
        description: "Karte mit dem übersetzten Text",
        appName: "BS Übersetzer",
        resultField: "translation",
        waiting: "Übersetzung wird geladen …",
        failed: "Die Übersetzung ist fehlgeschlagen.",
        cancelled: "Die Übersetzung wurde abgebrochen.",
        sourceLabel: "Ausgangstext",
        openLabel: "Im Übersetzer öffnen",
        headlineScript: HEADLINE_SCRIPT,
        deepLink: {
            text: "input",
            params: { source: "source_language", target: "target_language" },
        },
    });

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
                domain: z
                    .enum(DOMAINS)
                    .optional()
                    .describe(
                        "Fachgebiet für passende Fachbegriffe. Weglassen, wenn es keines gibt.",
                    ),
                glossary: z
                    .string()
                    .max(5000)
                    .optional()
                    .describe(
                        "Begriffe, die so übersetzt werden müssen, eine Zeile pro Begriff im Format «Begriff: gewünschte Übersetzung oder Erklärung».",
                    ),
            },
            annotations: {
                readOnlyHint: true,
                openWorldHint: false,
            },
            _meta: { ui: { resourceUri } },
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
                        domain: args.domain,
                        glossary: args.glossary,
                    },
                    { signal: extra.signal },
                );
                return toolResult({
                    translation,
                    source_language: source ?? null,
                    target_language: target,
                    app_url: context.appUrl,
                });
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

    server.registerTool(
        "detect_language",
        {
            title: "Sprache erkennen",
            description: DETECT_DESCRIPTION,
            inputSchema: {
                text: z
                    .string()
                    .min(1)
                    .max(MAX_TEXT_LENGTH)
                    .describe("Der Text, dessen Sprache erkannt werden soll."),
            },
            annotations: { readOnlyHint: true, openWorldHint: false },
        },
        async (args, extra) => {
            try {
                return toolResult({
                    ...(await detectLanguage(args.text, {
                        signal: extra.signal,
                    })),
                });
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
