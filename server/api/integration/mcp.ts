import { createIntegrationServer } from "../../utils/integration/server";

/**
 * MCP endpoint through which an AI assistant such as Open WebUI uses the translator (layer
 * app-integration). Off unless `NUXT_INTEGRATION_API_KEY` is set; callers send it as
 * `Authorization: Bearer <key>`.
 */
export default defineMcpEndpoint({
    enabled: (event) => Boolean(integrationSettings(event).apiKey),
    authenticate: (event) =>
        requireApiKey(event, integrationSettings(event).apiKey),
    createServer: (event) =>
        createIntegrationServer({ appUrl: appUrlOf(event) }),
});
