import crypto from "crypto";
import { NextFunction, Request, Response } from "express";

const JWT_SECRET = process.env.JWT_SECRET || "dev-exchange-secret-change-in-prod";
const DEMO_MODE = process.env.DEMO_MODE !== "false";

export interface AuthenticatedRequest extends Request {
    userId?: string;
}

function base64UrlEncode(input: Buffer | string): string {
    return Buffer.from(input)
        .toString("base64")
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");
}

function base64UrlDecode(input: string): string {
    const pad = 4 - (input.length % 4);
    const padded = input + (pad < 4 ? "=".repeat(pad) : "");
    return Buffer.from(padded.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
}

export function hashPassword(password: string): string {
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = crypto.scryptSync(password, salt, 64).toString("hex");
    return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
    const [salt, key] = storedHash.split(":");
    if (!salt || !key) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(key, "hex");
    return keyBuf.length === derived.length && crypto.timingSafeEqual(keyBuf, derived);
}

export function signJwt(payload: { userId: string; email?: string }, expiresInSec = 86400): string {
    const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const body = base64UrlEncode(
        JSON.stringify({
            ...payload,
            exp: Math.floor(Date.now() / 1000) + expiresInSec,
        })
    );
    const sig = base64UrlEncode(
        crypto.createHmac("sha256", JWT_SECRET).update(`${header}.${body}`).digest()
    );
    return `${header}.${body}.${sig}`;
}

export function verifyJwt(token: string): { userId: string; email?: string } | null {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = base64UrlEncode(
        crypto.createHmac("sha256", JWT_SECRET).update(`${header}.${body}`).digest()
    );
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return null;
    }
    try {
        const parsed = JSON.parse(base64UrlDecode(body));
        if (parsed.exp && parsed.exp < Math.floor(Date.now() / 1000)) {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
        const token = authHeader.slice(7);
        const decoded = verifyJwt(token);
        if (!decoded?.userId) {
            return res.status(401).json({ error: "Invalid or expired token" });
        }
        req.userId = decoded.userId;
        return next();
    }

    // HMAC-SHA256 API Key auth for bots / market makers
    const apiKey = req.headers["x-api-key"] as string | undefined;
    const timestamp = req.headers["x-timestamp"] as string | undefined;
    const signature = req.headers["x-signature"] as string | undefined;
    if (apiKey && timestamp && signature) {
        const ts = Number(timestamp);
        if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 30_000) {
            return res.status(401).json({ error: "Expired request timestamp" });
        }
        const payload = `${timestamp}${req.method}${req.originalUrl}${JSON.stringify(req.body || {})}`;
        const expectedSig = crypto
            .createHmac("sha256", process.env.API_HMAC_SECRET || JWT_SECRET)
            .update(payload)
            .digest("hex");
        if (
            signature.length === expectedSig.length &&
            crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSig))
        ) {
            req.userId = apiKey;
            return next();
        }
        return res.status(401).json({ error: "Invalid API signature" });
    }

    // Local development fallback when DEMO_MODE is enabled
    if (DEMO_MODE) {
        req.userId = (req.body?.userId || req.query?.userId || "1") as string;
        return next();
    }

    return res.status(401).json({ error: "Authentication required" });
}
