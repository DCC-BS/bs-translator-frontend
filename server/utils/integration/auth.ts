import { createHash, timingSafeEqual } from "node:crypto";

function digest(value: string): Buffer {
    return createHash("sha256").update(value).digest();
}

/**
 * True when `authorization` is `Bearer <apiKey>`. Both sides are hashed first so the
 * comparison takes the same time whatever the lengths are.
 */
export function hasValidBearer(
    authorization: string | null | undefined,
    apiKey: string,
): boolean {
    if (!apiKey || !authorization) {
        return false;
    }
    const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
    if (!match?.[1]) {
        return false;
    }
    return timingSafeEqual(digest(match[1]), digest(apiKey));
}
