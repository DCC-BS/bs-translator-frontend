# AI assistant integration

An AI assistant such as Bebbi Bot (Open WebUI) can use the translator when a user asks for a translation, and shows the
result as a card in the chat. This page is the contract; nothing in it is specific to Open WebUI, so any
[MCP](https://modelcontextprotocol.io) client can use it. The endpoint, the key check and the card shell come from the
`app-integration` layer of DCC-BS/nuxt-layers; this app holds the tool and its texts.

```
chat ──► assistant ── MCP (Streamable HTTP) ──► this app: /api/integration/mcp ──► backend /translation/text
                  ◄── result + ui://bs-translator/translation-card (MCP App) ──┘
```

The assistant reaches the **frontend only**. The Nitro server calls the backend, so the backend needs no new network path.

## Switch it on

| Variable                   | Meaning                                                                                                    |
| -------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `NUXT_INTEGRATION_ENABLED` | `true` switches the endpoint on. **Otherwise it answers 404.**                                             |
| `NUXT_INTEGRATION_API_KEY` | Optional. If set, callers must send it as `Authorization: Bearer <key>`; it also switches the endpoint on. |
| `NUXT_INTEGRATION_APP_URL` | Public URL of this app, used for the "Im Übersetzer öffnen" link. Defaults to the origin of the request.   |

The endpoint has **no login of its own**: it relies on the app being reachable only inside the internal network, and the
translator needs no user identity. Anyone who can reach the frontend can use it, the same as the app's own pages. If the app
is ever reachable from outside, set a key (`openssl rand -base64 32`) and give the same value to the assistant's tool
server connection.

## What the endpoint does

`POST /api/integration/mcp`, JSON-RPC 2.0, **stateless** (one server per request, no session, `GET` answers 405).

| Status    | When                                                                      |
| --------- | ------------------------------------------------------------------------- |
| 404       | not switched on (`NUXT_INTEGRATION_ENABLED` unset and no key)             |
| 401       | only with a key configured: `Authorization` missing or not `Bearer <key>` |
| 405       | not `POST`                                                                |
| 200 / 202 | MCP answer / notification                                                 |

### Tool `translate_text`

| Argument          |                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| `text`            | required, at most 20,000 characters                                                                                |
| `target_language` | required; a code of `app/models/languages.ts` (`en-us`, `fr`, …). `EN`, `en_US` and `en` are normalised to `en-us` |
| `source_language` | optional; left out, the backend detects it (the result and the card link then carry `auto`)                        |
| `tone`, `context` | optional free text, passed to the backend                                                                          |
| `domain`          | optional subject area of the translator (`Legal`, `Medical`, `Government`, …), for matching terminology            |
| `glossary`        | optional, one `term: translation or explanation` per line                                                          |

The result is `structuredContent` `{ translation, source_language, target_language, app_url }`. The text block holds the
same JSON on purpose: Open WebUI then gives the model one copy instead of two. An unknown language, a failed or broken
stream, or an unreachable backend returns `isError: true` with a German message the model can pass on.

The tool description tells the model to use it instead of translating itself, not to repeat the translation (the card
shows it), and to ask when the target language is missing. Changing that behaviour means changing that description
(`server/utils/integration/server.ts`).

### Tool `detect_language`

`detect_language(text)` returns `{ language, confidence }` from the backend's own detection (`POST
/translation/detect-language`), as a code of the language list and a value from 0 to 1. It has no card; the model words the
answer. `translate_text` detects the source language itself, so the model only needs this tool when the person asks
which language a text is in.

### Result card (MCP App)

`_meta.ui.resourceUri` of the tool points at `ui://bs-translator/translation-card`, a single HTML document
(built by the layer from the settings in `server/utils/integration/server.ts`, MIME type `text/html;profile=mcp-app`, protocol `2026-01-26`). A host
that supports MCP Apps renders it in a sandboxed iframe and sends the tool input and result by `postMessage`.

- It shows the language pair, the translation, the source text (folded) and two buttons: **Kopieren** and
  **Im Übersetzer öffnen**.
- It needs no network: the resource declares an empty CSP, and the file contains no URL.
- Dark and light follow the host (`hostContext.theme`).
- A host without MCP Apps support ignores the card and the model has the text result.

### Link into the app

"Im Übersetzer öffnen" is `<app_url>/?text=…&source=…&target=…`. `app/utils/deepLink.ts` reads it: unknown language
codes are dropped, the text is cut at 10,000 characters, and the query is removed from the URL once it is applied so a
reload does not translate again. A text too long for a URL is left out; the link then carries the languages only.
Opening it sets the user's saved language cookies, like choosing the languages by hand.

## Add another tool

Register it in `createIntegrationServer` (`server/utils/integration/server.ts`) with `server.registerTool`, and point
`_meta.ui.resourceUri` at a card if it has one. The HTTP side (`server/api/integration/mcp.ts`) does not change.

## Adopt it in another app

1. Extend the `app-integration` layer, add `@modelcontextprotocol/sdk` and `zod`, and write `server/api/integration/mcp.ts`
   and `server/utils/integration/server.ts` as the layer's README shows.
2. Replace `translate.ts` with calls to that app's backend routes and register that app's tools.
3. Give it a card if a chat message is a poor fit for the result.

## Not covered yet

- **One key, no user.** Every call carries the same bearer key, and the backend sees the fixed client id
  `mcp-integration` (usage tracking). It does not know which person asked. The translator backend takes no user
  token today; apps whose backend validates Entra tokens (TextMate) need a token path first.
- **Files.** Only text goes through. Not offered, because they need file sharing between the assistant and the app:
  document translation (`/convert/doc`), audio transcription (`/transcription/audio`) and photo translation
  (`/translation/image`).
- **Tool cost.** Each tool adds its description to every chat message of a model that has the server switched on (roughly
  200 to 400 tokens per tool).
- **Streaming.** The tool waits for the whole translation. Long texts take as long as in the app.

## Test

`tests/e2e/integration.spec.ts` (runs with `mise run test:e2e`; the `e2e:serve` task switches the endpoint on) covers the tool
list, a translation in dummy mode, the error text, the card resource and the deep link.
