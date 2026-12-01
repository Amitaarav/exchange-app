import axios from "axios";
import { Depth, KLine, Ticker, Trade } from "./types";

// const BASE_URL = "https://exchange-proxy.100xdevs.com/api/v1";
const URL = process.env.NEXT_PUBLIC_BACKEND_HTTP_URL || "http://localhost:3000";
const BASE_URL = `${URL}/api/v1`;

export async function getTicker(market: string): Promise<Ticker> {
    const tickers = await getTickers();
    const ticker = tickers.find(t => t.symbol === market);
    if (!ticker) {
        throw new Error(`No ticker found for ${market}`);
    }
    return ticker;
}

export async function getTickers(): Promise<Ticker[]> {
    const response = await axios.get(`${BASE_URL}/tickers`);
    const data =  response.data;
    return Array.isArray(data) ? data : [];
}


export async function getDepth(market: string): Promise<Depth> {
    const response = await axios.get(`${BASE_URL}/depth?symbol=${market}`);
    return response.data;
}
export async function getTrades(market: string): Promise<Trade[]> {
    const response = await axios.get(`${BASE_URL}/trades?symbol=${market}`);
    return response.data;
}

export async function getKlines(market: string, interval: string, startTime: number, endTime: number): Promise<KLine[]> {
    const response = await axios.get(`${BASE_URL}/klines?symbol=${market}&interval=${interval}&startTime=${startTime}&endTime=${endTime}`);
    const data: KLine[] = response.data;
    return data.sort((x, y) => (Number(x.end) < Number(y.end) ? -1 : 1));
}

export async function getBalance(userId: string) {
    const response = await axios.get(`${BASE_URL}/balance?userId=${userId}`);
    return response.data;
}

export async function placeOrder(order: {
    market: string;
    price: string;
    quantity: string;
    side: "buy" | "sell";
    userId: string;
}) {
    const response = await axios.post(`${BASE_URL}/order`, order);
    return response.data;
}

export async function getOpenOrders(userId: string, market: string) {
    const response = await axios.get(`${BASE_URL}/order/open?userId=${userId}&market=${market}`);
    return response.data;
}

export async function cancelOrder(orderId: string, market: string) {
    const response = await axios.delete(`${BASE_URL}/order`, {
        data: { orderId, market }
    });
    return response.data;
}

export async function onRamp(amount: string, userId: string) {
    const response = await axios.post(`${BASE_URL}/onramp`, { amount, userId });
    return response.data;
}
