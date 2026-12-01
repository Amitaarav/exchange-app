import express from "express";
import cors from "cors";
import { orderRouter } from "./routes/order";
import { depthRouter } from "./routes/depth";
import { tradesRouter } from "./routes/trades";
import { klineRouter } from "./routes/kline";
import { tickersRouter } from "./routes/ticker";
import { balanceRouter } from "./routes/balance";
import { authRouter } from "./routes/auth";
import { onrampRouter } from "./routes/onramp";
import { rateLimit } from "./middleware/rateLimit";

const app = express();
app.use(cors());
app.use(express.json());
app.use(rateLimit(120, 10_000));

app.get("/health", (_req, res) => {
    res.json({ status: "ok", uptime: process.uptime(), timestamp: Date.now() });
});

app.use("/api/v1/auth", authRouter);
app.use("/api/v1/onramp", onrampRouter);
app.use("/api/v1/order", orderRouter);
app.use("/api/v1/depth", depthRouter);
app.use("/api/v1/trades", tradesRouter);
app.use("/api/v1/klines", klineRouter);
app.use("/api/v1/tickers", tickersRouter);
app.use("/api/v1/balance", balanceRouter);


app.listen(3000, () => {
    console.log("Server is running on port 3000");
});