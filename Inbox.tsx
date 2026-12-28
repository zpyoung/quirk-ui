import {
  Calendar,
  FileText,
  Folder,
  Inbox as InboxIcon,
  PenLine,
  Search,
  Settings,
  Star,
} from "lucide-react";
import type { Style } from "./styles";
import "./inbox.css";

const nav = [
  { Icon: InboxIcon, label: "Inbox", badge: 3, push: false },
  { Icon: Folder, label: "Projects", badge: 0, push: false },
  { Icon: Calendar, label: "Calendar", badge: 0, push: false },
  { Icon: FileText, label: "Docs", badge: 0, push: false },
  { Icon: Settings, label: "Settings", badge: 0, push: true },
];

const messages = [
  {
    name: "Ava Reynolds",
    initials: "AR",
    color: "#5055ed",
    subject: "Launch brief for Friday",
    snippet: " — draft copy is ready for review",
    time: "9:41 AM",
    tag: "Design",
    unread: true,
  },
  {
    name: "Marcus Chen",
    initials: "MC",
    color: "#c34e15",
    subject: "Q3 budget approved",
    snippet: " — updated sheet attached",
    time: "8:15 AM",
    tag: "Finance",
    unread: true,
  },
  {
    name: "Sofia Park",
    initials: "SP",
    color: "#008363",
    subject: "Sync notes and owners",
    snippet: " — decisions summarized in the doc",
    time: "Yesterday",
    tag: "Ops",
    unread: true,
  },
  {
    name: "James Webb",
    initials: "JW",
    color: "#c22e75",
    subject: "Invoice #2481 paid",
    snippet: " — receipt saved to Drive",
    time: "Yesterday",
    tag: "Finance",
    unread: false,
  },
];

export default function Inbox({ style: o }: { style: Style }) {
  return (
    <div
      className="inbox-app"
      data-nav={o.navigation ?? "side"}
      data-active={o.navActive ?? "tint"}
      data-layout={o.inboxLayout ?? "rows"}
      data-unread={o.unread ?? "dot"}
      data-avatar={o.avatar ?? "circle"}
    >
      <nav className="ib-nav" aria-label="Workspace">
        <div className="ib-brand">
          <span className="ib-logo">
            <InboxIcon />
          </span>
          <span className="ib-brand-name">Northwind</span>
        </div>
        {nav.map(({ Icon, label, badge, push }, i) => (
          <span
            key={label}
            className={
              "ib-item" + (i === 0 ? " active" : "") + (push ? " ib-push" : "")
            }
            aria-current={i === 0 ? "page" : undefined}
          >
            <Icon />
            <span className="ib-label">{label}</span>
            {badge ? <span className="ib-badge">{badge}</span> : null}
          </span>
        ))}
      </nav>
      <div className="ib-main">
        <div className="ib-head">
          <div>
            <h2>Inbox</h2>
            <p className="ib-sub">3 unread messages</p>
          </div>
          <span className="ib-search">
            <Search />
            <span className="ib-search-label">Search</span>
          </span>
          <span className="ib-compose">
            <PenLine />
            <span className="ib-compose-label">New message</span>
          </span>
        </div>
        <div className="ib-tabs">
          <span className="ib-tab on">All</span>
          <span className="ib-tab">Mentions</span>
          <span className="ib-tab">
            <Star />
            Starred
          </span>
        </div>
        <div className="ib-list">
          {messages.map((m) => (
            <article key={m.name} className="ib-msg" data-read={!m.unread}>
              <span className="ib-dot" />
              <span className="ib-avatar" style={{ background: m.color }}>
                {m.initials}
              </span>
              <div className="ib-body">
                <div className="ib-top">
                  <span className="ib-sender">{m.name}</span>
                  <span
                    className="ib-tag"
                    style={{
                      color: m.color,
                      background: `color-mix(in srgb, ${m.color} 12%, transparent)`,
                    }}
                  >
                    {m.tag}
                  </span>
                </div>
                <p className="ib-subject">
                  {m.subject}
                  <span className="ib-snippet">{m.snippet}</span>
                </p>
              </div>
              <span className="ib-time">{m.time}</span>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
