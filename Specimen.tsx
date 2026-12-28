import {
  CalendarDays,
  Check,
  Circle,
  CircleCheck,
  CircleDashed,
  Clock,
  FileText,
  MessageSquare,
  Plus,
  Rocket,
  Users,
} from "lucide-react";
import "./specimen.css";

const team = [
  ["AR", "#5055ed"],
  ["JM", "#008363"],
  ["KT", "#c34e15"],
];
function Avatars() {
  return (
    <span className="people">
      {team.map(([initials, color]) => (
        <span key={initials} style={{ background: color }}>
          {initials}
        </span>
      ))}
    </span>
  );
}
function AddTask() {
  return (
    <span className="primary">
      <Plus />
      Add task
    </span>
  );
}
const tasks = [
  { title: "Finalize homepage copy", Icon: CircleCheck, detail: "Jun 12" },
  { title: "Design pricing page", Icon: CircleDashed, detail: "In review" },
  { title: "Test checkout", Icon: Circle, detail: "Jun 16" },
];
function Workspace() {
  return (
    <div className="panel project">
      <div className="spec-row">
        <span className="spec-icon">
          <Rocket />
        </span>
        <h2>Website launch</h2>
        <span className="pill">In progress</span>
      </div>
      <div className="spec-row muted">
        <Avatars />3 contributors
        <span className="spec-date">
          <CalendarDays />
          Jun 18
        </span>
      </div>
      <div>
        <div className="spec-row">
          <b>Progress</b>
          <span className="muted">18 of 25 tasks</span>
        </div>
        <div className="spec-progress">
          <div />
        </div>
      </div>
      <div>
        {tasks.map(({ title, Icon, detail }) => (
          <div key={title} className="spec-row spec-task">
            <Icon />
            <span>{title}</span>
            <small>{detail}</small>
          </div>
        ))}
      </div>
      <div className="spec-row">
        <span className="muted">
          <Users />
          Invite team
        </span>
        <AddTask />
      </div>
    </div>
  );
}
function Typography() {
  return (
    <div className="spec-article">
      <h2>Notes from the design review</h2>
      <p>
        We watched five people try the new checkout. Four missed the option to
        pick up their order at a nearby store.
      </p>
      <p>
        For the next round, we’ll put both delivery options above the address
        fields and show when each order will be ready.
      </p>
      <div className="spec-row muted">
        <Clock />
        Maya Chen · 4 min read
      </div>
    </div>
  );
}
const schedule = [
  {
    Icon: CalendarDays,
    title: "Design review",
    sub: "Product team",
    time: "10:00",
  },
  {
    Icon: FileText,
    title: "Launch brief",
    sub: "Shared by Maya",
    time: "11:30",
  },
  {
    Icon: MessageSquare,
    title: "Sprint notes",
    sub: "12 comments",
    time: "13:00",
  },
  {
    Icon: CircleCheck,
    title: "Approve invoice",
    sub: "Finance",
    time: "15:30",
  },
];
function Schedule() {
  return (
    <div className="panel schedule">
      <h2>Today</h2>
      {schedule.map(({ Icon, title, sub, time }) => (
        <div className="spec-row" key={title}>
          <span className="spec-icon">
            <Icon />
          </span>
          <span>
            {title}
            <small>{sub}</small>
          </span>
          <small>{time}</small>
        </div>
      ))}
    </div>
  );
}
function ProjectCard() {
  return (
    <div className="panel campaign">
      <div className="spec-banner">
        <span className="pill">Live</span>
      </div>
      <h2>Spring campaign</h2>
      <p className="muted">Landing pages and emails for the spring release.</p>
      <div className="spec-row">
        <Avatars />
        <span className="muted">
          <CalendarDays />
          Due Jun 18
        </span>
      </div>
    </div>
  );
}
function Accent() {
  return (
    <div className="panel project">
      <h2>Invite teammates</h2>
      <div className="spec-row muted">
        <Users />
        Website launch
      </div>
      <div className="spec-row spec-selected">
        <span>
          <Check />
        </span>
        Can edit
      </div>
      <div className="spec-row spec-task">
        <Circle />
        Can view
      </div>
      <span className="primary">
        <Plus />
        Send invitation
      </span>
    </div>
  );
}
const samples = {
  workspace: Workspace,
  button: AddTask,
  typography: Typography,
  accent: Accent,
  spacing: Schedule,
  cards: ProjectCard,
};
export default function Specimen({ sample }: { sample: keyof typeof samples }) {
  const Content = samples[sample];
  return (
    <div className="specimen">
      <Content />
    </div>
  );
}
