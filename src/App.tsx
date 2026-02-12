import React, { useEffect, useMemo, useState } from "react";
import "./App.css";

type ActionKind = "new" | "rewatch" | "buy";
type EntryKind = ActionKind | "monthly";

type HistoryEntry = {
    timestamp: string;
    kind: EntryKind;
    delta: number;
    movie?: string;
};

type Defaults = { newDelta: number; rewatchDelta: number; currency: string };
type HistoryResponse = { balance: number; entries: HistoryEntry[]; defaults?: Defaults };

async function add(kind: ActionKind, delta: number, movie?: string) {
    await fetch("/api/add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, delta, movie }),
    });
}

async function loadHistory(): Promise<HistoryResponse> {
    const res = await fetch("/api/history");
    if (!res.ok) throw new Error(`Failed to load history: ${ res.status }`);
    return res.json();
}

function formatDate(ts: string): string {
    const d = new Date(ts);
    const pad = (v: number) => v.toString().padStart(2, "0");
    return `${ pad(d.getDate()) }.${ pad(d.getMonth() + 1) }.${ d.getFullYear() }`;
}

function currencySymbol(code: string): string {
    if (code === "EUR") return "€";
    if (code === "USD") return "$";
    if (code === "GBP") return "£";
    return code;
}

function tableLabelForKind(kind: EntryKind): React.JSX.Element {
    const cls =
        kind === "new"
            ? "fa-regular fa-eye"
            : kind === "rewatch"
                ? "fa-solid fa-repeat"
                : kind === "monthly"
                    ? "fa-regular fa-calendar-plus"
                    : "fa-solid fa-money-bill-1";

    return (
        <span className="iconCell">
      <i className={`tableLabel ${cls}`} aria-hidden="true" />
    </span>
    );
}

function labelForKind(kind: ActionKind): string {
    if (kind === "new") return "Neu geschaut";
    if (kind === "rewatch") return "Rewatch";
    return "Kauf";
}

export default function App() {
    const [ balance, setBalance ] = useState<number>(0);
    const [ entries, setEntries ] = useState<HistoryEntry[]>([]);
    const [ loading, setLoading ] = useState<boolean>(true);
    const [ error, setError ] = useState<string | null>(null);
    const [ defaults, setDefaults ] = useState<Defaults>({ newDelta: 10, rewatchDelta: 5, currency: "EUR" });

    // UI state
    const [detailsOpen, setDetailsOpen] = useState<boolean>(() => {
        return window.innerWidth > window.innerHeight;
    });
    const [ activeKind, setActiveKind ] = useState<ActionKind | null>(null);
    const [ movieName, setMovieName ] = useState<string>("");
    const [price, setPrice] = useState<string>("");

    useEffect(() => {
        const onResize = () => {
            setDetailsOpen(window.innerWidth > window.innerHeight);
        };

        window.addEventListener("resize", onResize);
        window.addEventListener("orientationchange", onResize);

        return () => {
            window.removeEventListener("resize", onResize);
            window.removeEventListener("orientationchange", onResize);
        };
    }, []);

    const refresh = async () => {
        try {
            setLoading(true);
            setError(null);
            const data = await loadHistory();
            setBalance(data.balance);
            setEntries(data.entries ?? []);
            if (data.defaults) setDefaults(data.defaults);
        } catch (e: any) {
            setError(e?.message ?? "Unknown error");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        refresh();
    }, []);

    const shownEntries = useMemo(() => {
        return entries.slice().sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    }, [entries]);

    const openAction = (kind: ActionKind) => {
        setActiveKind(kind);
        setMovieName("");
        setPrice("");
        setError(null);
    };

    const cancelAction = () => {
        setActiveKind(null);
        setMovieName("");
    };

    const confirmAction = async () => {
        if (!activeKind) return;

        const movie = movieName.trim();
        if (!movie) {
            setError("Bitte gib einen Filmnamen ein.");
            return;
        }

        let computedDelta: number;

        if (activeKind === "new") {
            computedDelta = defaults.newDelta;
        } else if (activeKind === "rewatch") {
            computedDelta = defaults.rewatchDelta;
        } else {
            // buy: parse price and make delta negative
            const parsed = Number(String(price).replace(",", "."));
            if (!Number.isFinite(parsed) || parsed <= 0) {
                setError("Bitte gib einen gültigen Preis > 0 ein.");
                return;
            }
            computedDelta = -parsed;
        }

        try {
            setError(null);
            await add(activeKind, computedDelta, movie);
            cancelAction();
            await refresh();
        } catch (e: any) {
            setError(e?.message ?? "Failed to add entry");
        }
    };

    const headline = activeKind ? `${ labelForKind(activeKind) }` : "";
    const cur = currencySymbol(defaults.currency);

    return (
        <div className="App">
            <div className="container">
                <div className="budget">{ loading ? "…" : `${ (balance.toFixed(2)).replace('.', ',') } ${cur}` }</div>

                { error && <div className="error">{ error }</div> }

                <div className="actions">
                    <button className="btn" onClick={ () => openAction("new") }>
                        Neu geschaut
                    </button>
                    <button className="btn" onClick={ () => openAction("rewatch") }>
                        Rewatch
                    </button>
                    <button className="btn btnDanger" onClick={ () => openAction("buy") }>
                        Kauf
                    </button>
                </div>

                { activeKind && (
                    <div className="panel">
                        <div className="panelTitle">{ headline }</div>

                        <div className="field">
                            <label className="label" htmlFor="movieName">
                                Filmname
                            </label>
                            <input
                                id="movieName"
                                className="input"
                                value={ movieName }
                                onChange={ (e) => setMovieName(e.target.value) }
                                placeholder="z.B. The Autopsy of Jane Doe"
                                autoFocus
                                onKeyDown={ (e) => {
                                    if (e.key === "Enter") confirmAction();
                                    if (e.key === "Escape") cancelAction();
                                } }
                            />
                            {activeKind === "buy" && (
                                <>
                                    <label className="label" htmlFor="price">
                                        Preis ({cur})
                                    </label>
                                    <input
                                        id="price"
                                        type="text"
                                        inputMode="decimal"
                                        className="input"
                                        value={price}
                                        onChange={(e) => setPrice(e.target.value)}
                                        placeholder="z.B. 12,99"
                                    />
                                </>
                            )}
                            <div className="detailsHint">
                                Buchung:{" "}
                                {activeKind === "buy"
                                    ? `-${price || "…"} ${cur}`
                                    : activeKind === "rewatch"
                                        ? `+${defaults.rewatchDelta} ${cur}`
                                        : `+${defaults.newDelta} ${cur}`}
                            </div>
                        </div>

                        <div className="panelButtons">
                            <button className="btnSmall" onClick={ cancelAction }>
                                Abbrechen
                            </button>
                            <button className="btnSmall btnPrimary" onClick={ confirmAction }>
                                Speichern
                            </button>
                        </div>
                    </div>
                ) }

                <div className="details">
                    <div className="detailsHeader">
                        <h3 className="detailsTitle">Letzte Einträge</h3>
                        <button className="btnSmall" onClick={ () => setDetailsOpen((v) => !v) }>
                            { detailsOpen ? "Ausblenden" : "Einblenden" }
                        </button>
                    </div>

                    { detailsOpen && (
                        <>
                            <div className="tableWrap">
                                <table className="table">
                                    <thead>
                                    <tr>
                                        <th>Datum</th>
                                        <th>Typ</th>
                                        <th>Budget Δ</th>
                                        <th>Film</th>
                                    </tr>
                                    </thead>
                                    <tbody>
                                    { shownEntries.map((e, idx) => (
                                        <tr key={ `${ e.timestamp }-${ idx }` }>
                                            <td className="mono">{ formatDate(e.timestamp) }</td>
                                            <td>{tableLabelForKind(e.kind)}</td>
                                            <td className="price">{ `${(e.delta > 0 ? `+ ${ e.delta }` : `- ${-e.delta}`).toString().replace('.', ',')} ${cur}` }</td>
                                            <td className="movieCell">{ e.movie ?? "" }</td>
                                        </tr>
                                    )) }

                                    { !loading && shownEntries.length === 0 && (
                                        <tr>
                                            <td colSpan={ 4 } className="empty">
                                                Noch keine Einträge.
                                            </td>
                                        </tr>
                                    ) }
                                    </tbody>
                                </table>
                            </div>
                        </>
                    ) }
                </div>
            </div>
        </div>
    );
}
