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

export function envNumber(name: string, fallback: number): number {
    const raw = process.env[name];
    if (typeof raw !== "string" || raw.trim() === "") return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
}

const DEFAULT_NEW_DELTA = envNumber("DEFAULT_NEW_DELTA", 10);
const DEFAULT_REWATCH_DELTA = envNumber("DEFAULT_REWATCH_DELTA", 5);
const DEFAULT_MONTHLY_DELTA = envNumber("DEFAULT_MONTHLY_DELTA", 15);
const DEFAULT_CURRENCY = process.env.DEFAULT_CURRENCY ?? "EUR";

const HISTORY_PATH = path.join(DATA_DIR, "history.jsonl");

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(HISTORY_PATH)) fs.writeFileSync(HISTORY_PATH, "", "utf8");

type ClientKind = "new" | "rewatch" | "buy";
type Kind = ClientKind | "monthly";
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

function readEntries(limit?: number): Entry[] {
    const text = fs.readFileSync(HISTORY_PATH, "utf8");
    const lines = text.trim().split("\n").filter(Boolean);
    const slice =
        typeof limit === "number"
            ? lines.slice(Math.max(0, lines.length - limit))
            : lines;
    const entries: Entry[] = [];
    for (const line of slice) {
        try { entries.push(JSON.parse(line)); } catch {}
    }
    return entries;
}

export function monthStartUtc(date: Date) {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

export function monthLastDayUtc(date: Date) {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
}

export function computeMissingMonthlyEntries(entries: Entry[], now: Date, monthlyDelta: number): Entry[] {
    if (monthlyDelta === 0) return [];

    const monthlyEntries = entries
        .filter((entry) => entry.kind === "monthly")
        .map((entry) => new Date(entry.timestamp))
        .filter((date) => !Number.isNaN(date.getTime()));

    const currentMonth = monthStartUtc(now);
    let nextMonthlyEntryDate = currentMonth;

    if (monthlyEntries.length > 0) {
        const latestMonthlyEntry = monthlyEntries.reduce((max, date) => (date > max ? date : max), monthlyEntries[0]);
        nextMonthlyEntryDate = monthStartUtc(latestMonthlyEntry);
        nextMonthlyEntryDate.setUTCMonth(nextMonthlyEntryDate.getUTCMonth() + 1);
    }

    const missingEntries: Entry[] = [];
    const cursor = new Date(nextMonthlyEntryDate);
    while (true) {
        const monthEnd = monthLastDayUtc(cursor);
        if (monthEnd > now) break;

        missingEntries.push({
            timestamp: monthEnd.toISOString(),
            kind: "monthly",
            delta: monthlyDelta,
            movie: "Monthly addition",
        });
        cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }

    return missingEntries;
}

async function ensureMonthlyAddition() {
    if (DEFAULT_MONTHLY_DELTA === 0) return;

    writeQueue = writeQueue.then(() => {
        const entries = readEntries();
        const missingEntries = computeMissingMonthlyEntries(entries, new Date(), DEFAULT_MONTHLY_DELTA);

        if (missingEntries.length === 0) return;
        fs.appendFileSync(
            HISTORY_PATH,
            missingEntries.map((entry) => JSON.stringify(entry)).join("\n") + "\n",
            "utf8"
        );
    });

    await writeQueue;
}

function calcBalance(entries: Entry[]) {
    return entries.reduce((sum, e) => sum + (Number(e.delta) || 0), 0);
}

app.get("/api/history", async (_req, res) => {
    await ensureMonthlyAddition();
    const entries = readEntries(200);
    res.json({
        balance: calcBalance(entries),
        entries,
        defaults: {
            newDelta: DEFAULT_NEW_DELTA,
            rewatchDelta: DEFAULT_REWATCH_DELTA,
            monthlyDelta: DEFAULT_MONTHLY_DELTA,
            currency: DEFAULT_CURRENCY,
        },
    });
});

app.post("/api/add", async (req, res) => {
    const kind: ClientKind = req.body.kind;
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

    await ensureMonthlyAddition();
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
