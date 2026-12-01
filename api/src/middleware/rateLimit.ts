import { NextFunction, Request, Response } from "express";

interface Bucket {
    count: number;
    resetAt: number;
}

const buckets = new Map<string, Bucket>();

export function rateLimit(maxRequests = 120, windowMs = 10_000) {
    return (req: Request, res: Response, next: NextFunction) => {
        const key = (req as any).userId || req.ip || "anonymous";
        const now = Date.now();
        let bucket = buckets.get(key);

        if (!bucket || now > bucket.resetAt) {
            bucket = { count: 0, resetAt: now + windowMs };
            buckets.set(key, bucket);
        }

        bucket.count += 1;
        res.setHeader("X-RateLimit-Limit", maxRequests.toString());
        res.setHeader("X-RateLimit-Remaining", Math.max(0, maxRequests - bucket.count).toString());

        if (bucket.count > maxRequests) {
            const retryAfterSec = Math.ceil((bucket.resetAt - now) / 1000);
            res.setHeader("Retry-After", retryAfterSec.toString());
            return res.status(429).json({ error: "Rate limit exceeded", retryAfterSec });
        }

        return next();
    };
}
