import { Router } from "express";
import { Client } from "pg";
import dotenv from "dotenv";
import { hashPassword, signJwt, verifyPassword } from "../middleware/auth";

dotenv.config();

const pgClient = new Client({
    user: process.env.POSTGRES_USER,
    host: process.env.HOST,
    database: process.env.POSTGRES_DB,
    password: process.env.POSTGRES_PASSWORD,
    port: Number(process.env.POSTGRES_PORT || 5432),
});

pgClient.connect().catch((err) => {
    console.error("Auth router DB connection error:", err);
});

export const authRouter = Router();

authRouter.post("/register", async (req, res) => {
    const { email, password } = req.body || {};
    if (typeof email !== "string" || !email.includes("@") || typeof password !== "string" || password.length < 6) {
        return res.status(400).json({ error: "Valid email and password (min 6 chars) required" });
    }

    try {
        const passwordHash = hashPassword(password);
        const result = await pgClient.query(
            `INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email`,
            [email.toLowerCase().trim(), passwordHash]
        );
        const user = result.rows[0];
        const token = signJwt({ userId: user.id.toString(), email: user.email });
        return res.status(201).json({ userId: user.id.toString(), email: user.email, token });
    } catch (err: any) {
        if (err?.code === "23505") {
            return res.status(409).json({ error: "Email already registered" });
        }
        console.error(err);
        return res.status(500).json({ error: "Registration failed" });
    }
});

authRouter.post("/login", async (req, res) => {
    const { email, password } = req.body || {};
    if (typeof email !== "string" || typeof password !== "string") {
        return res.status(400).json({ error: "Email and password required" });
    }

    try {
        const result = await pgClient.query(
            `SELECT id, email, password_hash FROM users WHERE email = $1`,
            [email.toLowerCase().trim()]
        );
        const user = result.rows[0];
        if (!user || !verifyPassword(password, user.password_hash)) {
            return res.status(401).json({ error: "Invalid credentials" });
        }
        const token = signJwt({ userId: user.id.toString(), email: user.email });
        return res.json({ userId: user.id.toString(), email: user.email, token });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ error: "Login failed" });
    }
});
