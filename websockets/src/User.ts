import { WebSocket } from "ws";
import { OutgoingMessage } from "./types/out";
import { SubscriptionManager } from "./SubscriptionManager";
import { IncomingMessage, SUBSCRIBE, UNSUBSCRIBE } from "./types/in";

export class User {
    private id: string;
    private ws: WebSocket;

    constructor(id: string, ws: WebSocket) {
        this.id = id;
        this.ws = ws;
        this.addListeners();
    }
    
    private subscriptions: string[] = [];

    public subscribe(subscription: string) {
        this.subscriptions.push(subscription);
    }

    public unsubscribe(subscription: string) {
        this.subscriptions = this.subscriptions.filter(s => s !== subscription);
    }

    emit(message: OutgoingMessage) {
        if (this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify(message));
        }
    }

    private addListeners() {
        this.ws.on("message", (message: string) => {
            try {
                const parsedMessage: IncomingMessage & { method?: string } = JSON.parse(message.toString());
                if (parsedMessage.method === "PING") {
                    if (this.ws.readyState === WebSocket.OPEN) {
                        this.ws.send(JSON.stringify({ type: "pong" }));
                    }
                    return;
                }
                if (parsedMessage.method === SUBSCRIBE && Array.isArray(parsedMessage.params)) {
                    parsedMessage.params.forEach(s => SubscriptionManager.getInstance().subscribe(this.id, s));
                }

                if (parsedMessage.method === UNSUBSCRIBE && Array.isArray(parsedMessage.params)) {
                    parsedMessage.params.forEach(s => SubscriptionManager.getInstance().unsubscribe(this.id, s));
                }
            } catch (e) {
                console.error("Invalid WebSocket message:", e);
            }
        });
    }

}