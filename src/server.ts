import express from "express";
import fs from "fs";
import path from "path";

const app = express();
app.use(express.json());

const DATA_DIR = process.env.DATA_DIR ?? "./data";
const HISTORY_PATH = path.join(DATA_DIR, "history.jsonl");

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(HISTORY_PATH)) fs.writeFileSync(HISTORY_PATH, "", "utf8");

type Kind = "new" | "rewatch" | "buy";
type Entry = { timestamp: string; kind: Kind; delta: number; movie: string };

function nowIso() {
    return new Date().toISOString();
}

let writeQueue = Promise.resolve();
function appendEntry(e: Entry) {
    writeQueue = writeQueue.then(
        () =>
            new Promise<void>((resolve, reject) => {
                fs.appendFile(HISTORY_PATH, JSON.stringify(e) + "\n", "utf8", (err) =>
                    err ? reject(err) : resolve()
                );
            })
    );

    return writeQueue;
}

function readEntries(limit = 200): Entry[] {
    const text = fs.readFileSync(HISTORY_PATH, "utf8");
    const lines = text.trim().split("\n").filter(Boolean);
    const slice = lines.slice(Math.max(0, lines.length - limit));
    const entries: Entry[] = [];
    for (const line of slice) {
        try { entries.push(JSON.parse(line)); } catch {}
    }
    return entries;
}

function calcBalance(entries: Entry[]) {
    return entries.reduce((sum, e) => sum + (Number(e.delta) || 0), 0);
}

app.get("/api/history", (_req, res) => {
    const entries = readEntries(200);
    res.json({ balance: calcBalance(entries), entries });
});

app.post("/api/add", async (req, res) => {
    const kind: Kind = req.body.kind;
    const movie: string = req.body.movie;
    let delta: number | undefined = req.body.delta;

    if (kind === "buy" && !delta) return res.status(400).json({ error: "missing delta for buy" });
    if ((kind === "new" || kind === "rewatch") && !delta) delta = kind === "new" ? 10 : 5;
    if (!delta) return res.status(400).json({ error: "invalid kind" });

    const entry: Entry = { timestamp: nowIso(), kind, delta, movie };
    await appendEntry(entry);
    res.json({ ok: true });
});

app.listen(3001, () => console.log("API on :3001"));
