import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { createIntegrationServer } from "../../utils/integration/server";

/** Caller of an internal-only deployment: no key, no user identity. */
const INTERNAL_CALLER: AuthInfo = {
    token: "internal",
    clientId: "internal",
    scopes: [],
};

/**
 * MCP endpoint through which an AI assistant such as Open WebUI uses the translator (layer
 * app-integration). Off unless `NUXT_INTEGRATION_ENABLED=true`. It has no login of its own: the
 * app is reachable only inside the internal network, and the translator needs no user identity.
 * If `NUXT_INTEGRATION_API_KEY` is set anyway, callers must send it as `Authorization: Bearer <key>`.
 */
export default defineMcpEndpoint({
    enabled: (event) => {
        const settings = integrationSettings(event);
        return Boolean(settings.enabled) || Boolean(settings.apiKey);
    },
    authenticate: (event) => {
        const { apiKey } = integrationSettings(event);
        return apiKey ? requireApiKey(event, apiKey) : INTERNAL_CALLER;
    },
    createServer: (event) =>
        createIntegrationServer({ appUrl: appUrlOf(event) }),
});
