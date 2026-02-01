import express from "express";
import fs from "fs";
import path from "path";

const app = express();
app.use(express.json());

// ----------------------------
// Runtime configuration
// ----------------------------
const PORT = Number(process.env.PORT ?? 3001); // dev default
const DATA_DIR = process.env.DATA_DIR ?? "./data";
const BUILD_DIR = process.env.BUILD_DIR ?? path.join(process.cwd(), "build");

const DEFAULT_NEW_DELTA = Number(process.env.DEFAULT_NEW_DELTA ?? 10);
const DEFAULT_REWATCH_DELTA = Number(process.env.DEFAULT_REWATCH_DELTA ?? 5);
const DEFAULT_CURRENCY = process.env.DEFAULT_CURRENCY ?? "EUR";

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
    res.json({
        balance: calcBalance(entries),
        entries,
        defaults: {
            newDelta: DEFAULT_NEW_DELTA,
            rewatchDelta: DEFAULT_REWATCH_DELTA,
            currency: DEFAULT_CURRENCY,
        },
    });
});

app.post("/api/add", async (req, res) => {
    const kind: Kind = req.body.kind;
    const movie: string = req.body.movie;
    let delta: number | undefined = req.body.delta;

    if (!movie || typeof movie !== "string") {
        return res.status(400).json({ error: "missing movie" });
    }

    // if client doesn't send delta for new/rewatch, use env defaults
    if (kind === "buy") {
        if (typeof delta !== "number" || !Number.isFinite(delta) || delta === 0) {
            return res.status(400).json({ error: "missing delta for buy" });
        }
    } else if (kind === "new") {
        if (typeof delta !== "number") delta = DEFAULT_NEW_DELTA;
    } else if (kind === "rewatch") {
        if (typeof delta !== "number") delta = DEFAULT_REWATCH_DELTA;
    } else {
        return res.status(400).json({ error: "invalid kind" });
    }

    if (typeof delta !== "number" || !Number.isFinite(delta) || delta === 0) {
        return res.status(400).json({ error: "invalid delta" });
    }

    const entry: Entry = { timestamp: nowIso(), kind, delta, movie };
    await appendEntry(entry);
    res.json({ ok: true });
});

// ----------------------------
// Serve built React app (Docker/prod)
// Only enabled when BUILD_DIR exists
// ----------------------------
if (fs.existsSync(path.join(BUILD_DIR, "index.html"))) {
    app.use(express.static(BUILD_DIR));
    app.get("*", (_req, res) => res.sendFile(path.join(BUILD_DIR, "index.html")));
}

app.listen(PORT, () => console.log(`API/UI on :${PORT}`));
