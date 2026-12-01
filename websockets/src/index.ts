import { WebSocketServer, WebSocket } from "ws";
import { UserManager } from "./UserManager";

interface HeartbeatSocket extends WebSocket {
    isAlive?: boolean;
}

const wss = new WebSocketServer({ port: 3001 });

wss.on("connection", (ws: HeartbeatSocket) => {
    ws.isAlive = true;
    ws.on("pong", () => {
        ws.isAlive = true;
    });
    UserManager.getInstance().addUser(ws);
});

const heartbeat = setInterval(() => {
    wss.clients.forEach((client) => {
        const ws = client as HeartbeatSocket;
        if (ws.isAlive === false) {
            return ws.terminate();
        }
        ws.isAlive = false;
        ws.ping();
    });
}, 30_000);

const shutdown = () => {
    clearInterval(heartbeat);
    wss.close(() => process.exit(0));
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
