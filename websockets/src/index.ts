import { WebSocketServer, WebSocket } from "ws";
import { UserManager } from "./UserManager";

const wss = new WebSocketServer({ port: 3001 });
// on connection call the addUser method from UserManager
wss.on("connection", (ws : WebSocket) => {
    UserManager.getInstance().addUser(ws);
});
