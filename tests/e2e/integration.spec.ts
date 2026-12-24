import { expect, test } from "@playwright/test";
import { skipTour } from "./helpers";

const MCP_PATH = "/api/integration/mcp";
const CARD_URI = "ui://bs-translator/translation-card";

const headers = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
};

let nextId = 0;
function rpc(method: string, params?: object) {
    return { jsonrpc: "2.0", id: ++nextId, method, params };
}

test.describe("MCP endpoint for AI assistants", () => {
    test("answers without a key (internal deployment)", async ({ request }) => {
        const response = await request.post(MCP_PATH, {
            headers,
            data: rpc("tools/list"),
        });
        expect(response.status()).toBe(200);
    });

    test("is stateless: GET is not allowed", async ({ request }) => {
        const response = await request.get(MCP_PATH, { headers });
        expect(response.status()).toBe(405);
    });

    test("lists translate_text with the result card and detect_language without", async ({
        request,
    }) => {
        const response = await request.post(MCP_PATH, {
            headers,
            data: rpc("tools/list"),
        });
        expect(response.status()).toBe(200);
        const { result } = await response.json();

        expect(result.tools.map((t: { name: string }) => t.name)).toEqual([
            "translate_text",
            "detect_language",
        ]);
        const [tool, detect] = result.tools;
        expect(tool.inputSchema.required).toEqual(["text", "target_language"]);
        expect(tool.inputSchema.properties.domain.enum).toContain("Legal");
        expect(tool.inputSchema.properties.domain.enum).not.toContain("None");
        expect(tool.inputSchema.properties.glossary).toBeDefined();
        // The host finds the card through this key (MCP Apps).
        expect(tool._meta.ui.resourceUri).toBe(CARD_URI);
        expect(detect._meta).toBeUndefined();
    });

    test("detects the language of a text", async ({ request }) => {
        const response = await request.post(MCP_PATH, {
            headers,
            data: rpc("tools/call", {
                name: "detect_language",
                arguments: { text: "Guten Tag, wie geht es Ihnen?" },
            }),
        });
        const { result } = await response.json();
        expect(result.isError).toBeFalsy();
        expect(result.structuredContent).toEqual({
            language: "de",
            confidence: 0.99,
        });
        expect(JSON.parse(result.content[0].text)).toEqual(
            result.structuredContent,
        );
    });

    test("accepts a domain and a glossary", async ({ request }) => {
        const response = await request.post(MCP_PATH, {
            headers,
            data: rpc("tools/call", {
                name: "translate_text",
                arguments: {
                    text: "Die Beschwerde wurde abgewiesen.",
                    target_language: "fr",
                    domain: "Legal",
                    glossary: "Beschwerde: recours",
                },
            }),
        });
        const { result } = await response.json();
        expect(result.isError).toBeFalsy();
        expect(result.structuredContent.target_language).toBe("fr");
    });

    test("translates and returns one structured result", async ({
        request,
    }) => {
        const response = await request.post(MCP_PATH, {
            headers,
            data: rpc("tools/call", {
                name: "translate_text",
                arguments: { text: "Guten Tag", target_language: "EN" },
            }),
        });
        const { result } = await response.json();

        expect(result.isError).toBeUndefined();
        expect(result.structuredContent).toMatchObject({
            translation: "[Dummy] Guten Tag",
            source_language: "auto",
            // "EN" is normalised to the English the app offers
            target_language: "en-us",
        });
        // Open WebUI shows the model one copy when the text block equals the structured content.
        expect(JSON.parse(result.content[0].text)).toEqual(
            result.structuredContent,
        );
    });

    test("tells the model which codes exist when the language is unknown", async ({
        request,
    }) => {
        const response = await request.post(MCP_PATH, {
            headers,
            data: rpc("tools/call", {
                name: "translate_text",
                arguments: { text: "Hallo", target_language: "klingon" },
            }),
        });
        const { result } = await response.json();

        expect(result.isError).toBe(true);
        expect(result.content[0].text).toContain("«klingon»");
        expect(result.content[0].text).toContain("en-us");
    });

    test("serves the result card as an MCP App", async ({ request }) => {
        const response = await request.post(MCP_PATH, {
            headers,
            data: rpc("resources/read", { uri: CARD_URI }),
        });
        const { result } = await response.json();
        const [card] = result.contents;

        expect(card.mimeType).toBe("text/html;profile=mcp-app");
        expect(card.text).toContain("ui/initialize");
        // The host gives the card no network access, so it must not ask for any.
        expect(card._meta.ui.csp).toEqual({});
        expect(card.text).not.toMatch(/https?:\/\//);
    });
});

test.describe("Deep link from the result card", () => {
    const dummyTranslation = (text: string) =>
        `This is a dummy translation response for: "${text}"`;

    test("prefills the text and languages and translates", async ({
        page,
        context,
    }) => {
        await skipTour(context);

        await page.goto("/?text=Das%20ist%20ein%20Test.&source=de&target=fr");

        await expect(page.getByTestId("sourceTextInput")).toHaveValue(
            "Das ist ein Test.",
        );
        await expect(page.getByTestId("targetMarkdown")).toContainText(
            dummyTranslation("Das ist ein Test."),
        );
        // The link is used up: a reload must not translate again.
        await expect(page).toHaveURL(/\/$/);
    });

    test("ignores unknown languages and leaves the page usable", async ({
        page,
        context,
    }) => {
        await skipTour(context);

        await page.goto("/?target=klingon&source=zz");

        await expect(page.getByTestId("sourceTextInput")).toHaveValue("");
        // The page still works with its normal selectors.
        await expect(page.getByTestId("sourceTextInput")).toBeVisible();
    });

    test("does not take inherited property names for languages", async ({
        page,
        context,
    }) => {
        await skipTour(context);

        await page.goto("/?text=Hallo&source=constructor&target=constructor");

        await expect(page.getByTestId("sourceTextInput")).toHaveValue("Hallo");
        const cookies = await context.cookies();
        expect(cookies.map((cookie) => cookie.value)).not.toContain(
            "constructor",
        );
    });
});
