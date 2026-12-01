import fs from "fs";
import { MessageFromApi } from "../types/fromApi";

export interface WalEntry {
    seq: number;
    timestamp: number;
    message: MessageFromApi;
}

export class WriteAheadLog {
    private filePath: string;

    constructor(filePath: string = "./wal.ndjson") {
        this.filePath = filePath;
    }

    append(entry: WalEntry) {
        fs.appendFileSync(this.filePath, JSON.stringify(entry) + "\n");
    }

    readAfter(lastSeq: number): WalEntry[] {
        if (!fs.existsSync(this.filePath)) {
            return [];
        }
        const content = fs.readFileSync(this.filePath, "utf-8");
        const entries: WalEntry[] = [];
        for (const line of content.split("\n")) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            try {
                const parsed: WalEntry = JSON.parse(trimmed);
                if (parsed.seq > lastSeq) {
                    entries.push(parsed);
                }
            } catch {
                // Skip truncated trailing line if a crash occurred mid-append
            }
        }
        return entries.sort((a, b) => a.seq - b.seq);
    }

    truncate() {
        if (fs.existsSync(this.filePath)) {
            fs.writeFileSync(this.filePath, "");
        }
    }
}
