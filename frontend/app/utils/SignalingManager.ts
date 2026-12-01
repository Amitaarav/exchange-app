import { Ticker } from "./types";

// export const BASE_URL = "wss://ws.backpack.exchange/"
export const BASE_URL = process.env.NEXT_PUBLIC_BACKEND_WS_URL || "ws://localhost:3001";

export class SignalingManager {
    private ws: WebSocket;
    private static instance: SignalingManager;
    private bufferedMessages: any[] = [];
    private activeSubscriptions: Set<string> = new Set();
    private callbacks: any = {};
    private id: number;
    private initialized: boolean = false;
    private reconnectAttempts: number = 0;

    private constructor() {
        this.ws = new WebSocket(BASE_URL);
        this.bufferedMessages = [];
        this.id = 1;
        this.init();
    }

    public static getInstance() {
        if (!this.instance)  {
            this.instance = new SignalingManager();
        }
        return this.instance;
    }

    private scheduleReconnect() {
        const delayMs = Math.min(15_000, 1000 * Math.pow(2, this.reconnectAttempts));
        this.reconnectAttempts += 1;
        setTimeout(() => {
            this.ws = new WebSocket(BASE_URL);
            this.init();
        }, delayMs);
    }

    init() {
        this.ws.onopen = () => {
            this.initialized = true;
            this.reconnectAttempts = 0;
            if (this.activeSubscriptions.size > 0) {
                this.ws.send(JSON.stringify({
                    method: "SUBSCRIBE",
                    params: Array.from(this.activeSubscriptions),
                    id: this.id++
                }));
            }
            this.bufferedMessages.forEach(message => {
                this.ws.send(JSON.stringify(message));
            });
            this.bufferedMessages = [];
        }
        this.ws.onclose = () => {
            this.initialized = false;
            this.scheduleReconnect();
        }
        this.ws.onerror = () => {
            this.ws.close();
        }
        this.ws.onmessage = (event) => {
            const message = JSON.parse(event.data);
            const type = message?.data?.e;
            if (!type) return;
            if (this.callbacks[type]) {
                //@ts-ignore
                this.callbacks[type].forEach(({ callback }) => {
                    if (type === "ticker") {
                        const newTicker: Partial<Ticker> = {
                            lastPrice: message.data.c,
                            high: message.data.h,
                            low: message.data.l,
                            volume: message.data.v,
                            quoteVolume: message.data.V,
                            symbol: message.data.s,
                        }
                        console.log(newTicker);
                        callback(newTicker);
                    }
                    if (type === "depth") {
                        const updatedBids = message.data.b;
                        const updatedAsks = message.data.a;
                        callback({ bids: updatedBids, asks: updatedAsks });
                    }
                    if (type === "trade") {
                        callback({
                            id: message.data.t,
                            isBuyerMaker: message.data.m,
                            price: message.data.p,
                            quantity: message.data.q,
                            quoteQuantity: (Number(message.data.p) * Number(message.data.q)).toString(),
                            timestamp: Date.now(),
                        });
                    }
                });
            }
        }
    }

    sendMessage(message: any) {
        if (message?.method === "SUBSCRIBE" && Array.isArray(message.params)) {
            message.params.forEach((p: string) => this.activeSubscriptions.add(p));
        } else if (message?.method === "UNSUBSCRIBE" && Array.isArray(message.params)) {
            message.params.forEach((p: string) => this.activeSubscriptions.delete(p));
        }

        const messageToSend = {
            ...message,
            id: this.id++
        }
        if (!this.initialized || this.ws.readyState !== WebSocket.OPEN) {
            this.bufferedMessages.push(messageToSend);
            return;
        }
        this.ws.send(JSON.stringify(messageToSend));
    }

    async registerCallback(type: string, callback: any, id: string) {
        this.callbacks[type] = this.callbacks[type] || [];
        this.callbacks[type].push({ callback, id });
        // "ticker" => callback
    }

    async deRegisterCallback(type: string, id: string) {
        if (this.callbacks[type]) {
            //@ts-ignore
            const index = this.callbacks[type].findIndex(callback => callback.id === id);
            if (index !== -1) {
                this.callbacks[type].splice(index, 1);
            }
        }
    }
}