import { useRef, useState, type CSSProperties } from "react";
import {
  ArrowUpRight,
  Eye,
  EyeOff,
  Search,
  SlidersHorizontal,
  Plus,
  X,
  Triangle,
  Music2,
  ShoppingBag,
} from "lucide-react";
import Chart from "./Chart";
import { EmptyState } from "./ui";
import { tokens, type Style } from "./styles";
import "./preview.css";

const entries = [
  ["Figma", "Software", "Jun 30, 2025", "−$24.00"],
  ["Stripe", "Income", "Jun 28, 2025", "+$4,250.00"],
  ["Vercel", "Hosting", "Jun 27, 2025", "−$20.00"],
  ["Spotify", "Music", "Jun 26, 2025", "−$11.99"],
];
function Brand({ name }: { name: string }) {
  const icon =
    name === "Figma" ? (
      <svg viewBox="0 0 20 30" width="15" height="22">
        <path fill="#f64c27" d="M10 0H5a5 5 0 0 0 0 10h5Z" />
        <path fill="#ff8273" d="M10 0h5a5 5 0 0 1 0 10h-5Z" />
        <path fill="#ad64ff" d="M10 10H5a5 5 0 0 0 0 10h5Z" />
        <circle cx="15" cy="15" r="5" fill="#13c3ff" />
        <path fill="#16d28d" d="M10 20H5a5 5 0 1 0 5 5Z" />
      </svg>
    ) : name === "Stripe" ? (
      <b>s</b>
    ) : name === "Vercel" ? (
      <Triangle size={17} fill="white" />
    ) : name === "Spotify" ? (
      <Music2 />
    ) : (
      <ShoppingBag />
    );
  return (
    <span
      className="brand"
      style={{
        background:
          name === "Stripe"
            ? "#655bff"
            : name === "Spotify"
              ? "#118848"
              : "#141416",
      }}
    >
      {icon}
    </span>
  );
}
export type Scene = "Dashboard" | "Transactions" | "Settings";
export function useDemo() {
  const [period, setPeriod] = useState("1M");
  const [hidden, setHidden] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [rows, setRows] = useState(entries);
  const [email, setEmail] = useState("alex@example.com");
  const [alerts, setAlerts] = useState(true);
  const [frequency, setFrequency] = useState("Weekly");
  return {
    period,
    setPeriod,
    hidden,
    setHidden,
    query,
    setQuery,
    filter,
    setFilter,
    rows,
    setRows,
    email,
    setEmail,
    alerts,
    setAlerts,
    frequency,
    setFrequency,
  };
}
type Demo = {
  period: string;
  setPeriod: (value: string) => void;
  hidden: boolean;
  setHidden: (value: boolean) => void;
  query: string;
  setQuery: (value: string) => void;
  filter: string;
  setFilter: (value: string) => void;
  rows: string[][];
  setRows: (value: string[][]) => void;
  email: string;
  setEmail: (value: string) => void;
  alerts: boolean;
  setAlerts: (value: boolean) => void;
  frequency: string;
  setFrequency: (value: string) => void;
};
export default function Preview({
  style,
  scene,
  d,
}: {
  style: Style;
  scene: Scene;
  d: Demo;
}) {
  const [adding, setAdding] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const rows = d.rows.filter(
    ([name, cat]) =>
      (name + " " + cat).toLowerCase().includes(d.query.toLowerCase()) &&
      (d.filter === "All" || (cat === "Income") === (d.filter === "Income")),
  );
  const theme = style.dark ? "dark" : "light";
  const previewTokens = tokens(style) as CSSProperties;
  return (
    <section className="preview" data-theme={theme} style={previewTokens}>
      <div className="sheet">
        <div className="row">
          <h1>{scene === "Dashboard" ? "Overview" : scene}</h1>
          {scene !== "Settings" && (
            <button className="primary" onClick={() => setAdding(!adding)}>
              {adding ? (
                <>
                  <X />
                  Cancel
                </>
              ) : (
                <>
                  <Plus />
                  Add transaction
                </>
              )}
            </button>
          )}
        </div>
        {scene === "Settings" ? (
          <div className="panel settings">
            <h2>Notifications</h2>
            <label>
              Email address
              <input
                type="email"
                value={d.email}
                onChange={(e) => d.setEmail(e.target.value)}
              />
            </label>
            <label className="row">
              Transaction alerts
              <input
                type="checkbox"
                checked={d.alerts}
                onChange={(e) => d.setAlerts(e.target.checked)}
              />
            </label>
            <label>
              Account summary
              <select
                value={d.frequency}
                onChange={(e) => d.setFrequency(e.target.value)}
              >
                {["Daily", "Weekly", "Monthly", "Never"].map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </label>
          </div>
        ) : (
          <>
            {adding && (
              <form
                className="panel settings"
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  const income = data.get("type") === "Income";
                  d.setRows([
                    [
                      String(data.get("name")),
                      income ? "Income" : "Expense",
                      "Jun 30, 2025",
                      (income ? "+" : "−") +
                        "$" +
                        Number(data.get("amount")).toFixed(2),
                    ],
                    ...d.rows,
                  ]);
                  d.setQuery("");
                  d.setFilter("All");
                  setAdding(false);
                }}
              >
                <label>
                  Merchant
                  <input name="name" required maxLength={36} />
                </label>
                <label>
                  Amount ($)
                  <input
                    name="amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                  />
                </label>
                <select aria-label="Transaction type" name="type">
                  <option>Expense</option>
                  <option>Income</option>
                </select>
                <button className="primary">Add to list</button>
              </form>
            )}
            {scene === "Dashboard" && (
              <div className="panel">
                <div className="row balance">
                  <div>
                    <div className="caption">
                      Total balance{" "}
                      <button
                        aria-label={d.hidden ? "Show balance" : "Hide balance"}
                        onClick={() => d.setHidden(!d.hidden)}
                      >
                        {d.hidden ? <EyeOff /> : <Eye />}
                      </button>
                    </div>
                    <strong>{d.hidden ? "••••••" : "$32,480.00"}</strong>
                    <div className="growth">
                      <span>
                        <ArrowUpRight />
                        {
                          {
                            "7D": "3.2",
                            "1M": "12.8",
                            "3M": "18.6",
                            "1Y": "34.2",
                          }[d.period]
                        }
                        %
                      </span>{" "}
                      vs. last{" "}
                      {
                        {
                          "7D": "week",
                          "1M": "month",
                          "3M": "quarter",
                          "1Y": "year",
                        }[d.period]
                      }
                    </div>
                  </div>
                  <div className="period">
                    {["7D", "1M", "3M", "1Y"].map((p) => (
                      <button
                        key={p}
                        aria-pressed={p === d.period}
                        onClick={() => d.setPeriod(p)}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
                {!d.hidden && (
                  <div className="graph">
                    <Chart
                      period={d.period}
                      chartKind={style.chartKind}
                      chartGrid={style.chartGrid}
                    />
                  </div>
                )}
              </div>
            )}
            <div className="panel ledger" data-table={style.tableStyle}>
              <div className="row">
                <h2>
                  {scene === "Dashboard"
                    ? "Recent transactions"
                    : "All transactions"}
                </h2>
                <div className="tools">
                  <label>
                    <Search />
                    <input
                      ref={searchRef}
                      aria-label="Search transactions"
                      placeholder="Search…"
                      value={d.query}
                      onChange={(e) => d.setQuery(e.target.value)}
                    />
                  </label>
                  <label>
                    <SlidersHorizontal />
                    {d.filter === "All" ? "Filter" : d.filter}
                    <select
                      aria-label="Filter transactions"
                      value={d.filter}
                      onChange={(e) => d.setFilter(e.target.value)}
                    >
                      <option>All</option>
                      <option>Income</option>
                      <option>Expenses</option>
                    </select>
                  </label>
                </div>
              </div>
              <div className="entry head">
                <span>Merchant</span>
                <span>Category</span>
                <span>Date</span>
                <span>Amount</span>
              </div>
              {rows.map(([name, cat, date, amount], i) => (
                <div className="entry" key={i}>
                  <span>
                    <Brand name={name} />
                    {name}
                  </span>
                  <span>{cat}</span>
                  <span>{date}</span>
                  <span className={cat === "Income" ? "positive" : ""}>
                    {amount}
                  </span>
                </div>
              ))}
              {!rows.length && (
                <div className="q-ui" data-theme={theme} style={previewTokens}>
                  <EmptyState
                    title="No matching transactions"
                    detail="Try a different search term or clear the filters."
                    actionLabel="Clear search and filters"
                    announce
                    onAction={() => {
                      d.setQuery("");
                      d.setFilter("All");
                      searchRef.current?.focus();
                    }}
                  />
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
