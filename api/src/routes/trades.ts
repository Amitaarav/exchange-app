import { Router } from "express";
import { Client } from "pg";
import dotenv from "dotenv";

dotenv.config();

const pgClient = new Client({
    user: process.env.POSTGRES_USER,
    host: process.env.HOST,
    database: process.env.POSTGRES_DB,
    password: process.env.POSTGRES_PASSWORD,
    port: Number(process.env.POSTGRES_PORT || 5432),
});

pgClient.connect().catch((err) => {
    console.error("Failed to connect trades router to DB:", err);
});

export const tradesRouter = Router();

tradesRouter.get("/", async (req, res) => {
    const market = (req.query.symbol || req.query.market) as string | undefined;
    try {
        const query = market
            ? `SELECT time, price, volume, currency_code FROM tata_prices WHERE currency_code = $1 ORDER BY time DESC LIMIT 50`
            : `SELECT time, price, volume, currency_code FROM tata_prices ORDER BY time DESC LIMIT 50`;
        const result = await pgClient.query(query, market ? [market] : []);
        res.json(
            result.rows.map((row, idx) => ({
                id: idx + 1,
                isBuyerMaker: false,
                price: row.price?.toString() ?? "0",
                quantity: row.volume?.toString() ?? "0",
                quoteQuantity: ((Number(row.price) || 0) * (Number(row.volume) || 0)).toString(),
                timestamp: new Date(row.time).getTime(),
            }))
        );
    } catch (err) {
        console.error(err);
        res.json([]);
    }
});
