import { Client } from 'pg';
import { Router } from "express";
import { RedisManager } from "../RedisManager";
import dotenv from "dotenv"

dotenv.config();

const pgClient = new Client({
    user: process.env.POSTGRES_USER,
    host: process.env.HOST,
    database: process.env.POSTGRES_DB,
    password:   process.env.POSTGRES_PASSWORD,
    port: (process.env.POSTGRES_PORT as unknown as number),
});

pgClient.connect((err) => {
    if (err) {
        console.error('Failed to connect to the database:', err.stack);
    } else {
        console.log('Connected to the database');
    }
});


export const klineRouter = Router();

klineRouter.get("/", async (req, res) => {
    const market = (req.query.symbol || req.query.market) as string | undefined;
    const { interval, startTime, endTime } = req.query;

    let tableName: string;
    switch (interval) {
        case '1m':
            tableName = 'klines_1m';
            break;
        case '1h':
            tableName = 'klines_1h';
            break;
        case '1w':
            tableName = 'klines_1w';
            break;
        default:
            return res.status(400).send('Invalid interval');
    }

    const start = new Date(Number(startTime) * 1000);
    const end = new Date(Number(endTime) * 1000);

    try {
        const query = market
            ? `SELECT * FROM ${tableName} WHERE bucket >= $1 AND bucket <= $2 AND currency_code = $3 ORDER BY bucket ASC`
            : `SELECT * FROM ${tableName} WHERE bucket >= $1 AND bucket <= $2 ORDER BY bucket ASC`;
        const values = market ? [start, end, market] : [start, end];

        const result = await pgClient.query(query, values);
        res.json(result.rows.map(x => ({
            close: x.close?.toString() ?? "0",
            end: x.bucket,
            high: x.high?.toString() ?? "0",
            low: x.low?.toString() ?? "0",
            open: x.open?.toString() ?? "0",
            quoteVolume: "0",
            start: x.bucket,
            trades: "0",
            volume: x.volume?.toString() ?? "0",
        })));
    } catch (err) {
        console.log(err);
        res.status(500).send(err);
    }
});