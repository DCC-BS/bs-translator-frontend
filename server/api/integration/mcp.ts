import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { hasValidBearer } from "../../utils/integration/auth";
import { createIntegrationServer } from "../../utils/integration/server";

/**
 * MCP endpoint (Streamable HTTP, stateless) through which an AI assistant such as
 * Open WebUI uses the translator. Off unless `NUXT_INTEGRATION_API_KEY` is set;
 * callers send it as `Authorization: Bearer <key>`.
 */
export default defineEventHandler(async (event) => {
    const config = useRuntimeConfig(event);
    const apiKey = config.integration.apiKey;

    // Without a key the endpoint does not exist, instead of being open.
    if (!apiKey) {
        throw createError({ statusCode: 404, statusMessage: "Not Found" });
    }
    if (!hasValidBearer(getHeader(event, "authorization"), apiKey)) {
        setResponseHeader(event, "WWW-Authenticate", "Bearer");
        throw createError({ statusCode: 401, statusMessage: "Unauthorized" });
    }

    // Stateless: there is no session to resume or to close.
    if (event.method !== "POST") {
        setResponseHeader(event, "Allow", "POST");
        throw createError({
            statusCode: 405,
            statusMessage: "Method Not Allowed",
        });
    }

    const server = createIntegrationServer({
        appUrl: config.integration.appUrl || getRequestURL(event).origin,
    });
    const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
    });
    await server.connect(transport);

    try {
        return await transport.handleRequest(toWebRequest(event));
    } finally {
        // handleRequest resolves with the whole JSON response: nothing streams past here.
        await transport.close();
        await server.close();
    }
});
