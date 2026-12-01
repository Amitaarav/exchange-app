import { Router } from "express";
import { RedisManager } from "../RedisManager";
import { ON_RAMP } from "../types";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";

export const onrampRouter = Router();

onrampRouter.post("/", requireAuth, async (req: AuthenticatedRequest, res) => {
    const { amount, txnId } = req.body || {};
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
        return res.status(400).json({ error: "Positive amount required" });
    }

    const userId = req.userId || "1";
    RedisManager.getInstance().sendOnly({
        type: ON_RAMP,
        data: {
            amount: numAmount.toString(),
            userId,
            txnId: txnId || `txn_${Date.now()}`
        }
    });

    return res.json({ status: "credited", userId, amount: numAmount });
});
