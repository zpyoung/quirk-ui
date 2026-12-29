import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  CalendarDays,
  Check,
  ChevronRight,
  Circle,
  Flag,
  Plus,
  SearchX,
  X,
} from "lucide-react";
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  Heading,
  Progress,
  SelectField,
  Status,
  TextField,
  Textarea,
} from "@zpyoung/quirk-ui";
import type { PageProps } from "../catalog";
import "./task-manager.css";

type ToneName = "info" | "success" | "warning" | "danger" | "neutral";
type StatusKey = "backlog" | "in-progress" | "in-review" | "done";
type PriorityKey = "urgent" | "high" | "normal" | "low";

interface TaskItem {
  id: string;
  title: string;
  status: StatusKey;
  priority: PriorityKey;
  assignee: string;
  due: string;
  detail: string;
}

const STORAGE_KEY = "quirk.compositions.tasks.v1";
const STATUS_ORDER: StatusKey[] = [
  "backlog",
  "in-progress",
  "in-review",
  "done",
];
const PRIORITY_ORDER: PriorityKey[] = ["urgent", "high", "normal", "low"];
const PEOPLE = [
  "Mara Solis",
  "Jonah Park",
  "Priya Nair",
  "Leo Grant",
  "Ana Ruiz",
];

const STATUS_META: Record<StatusKey, { label: string; tone: ToneName }> = {
  backlog: { label: "Backlog", tone: "neutral" },
  "in-progress": { label: "In progress", tone: "info" },
  "in-review": { label: "In review", tone: "warning" },
  done: { label: "Done", tone: "success" },
};

const PRIORITY_META: Record<PriorityKey, { label: string; tone: ToneName }> = {
  urgent: { label: "Urgent", tone: "danger" },
  high: { label: "High", tone: "warning" },
  normal: { label: "Normal", tone: "info" },
  low: { label: "Low", tone: "neutral" },
};

const SEED_TASKS: TaskItem[] = [
  {
    id: "REL-214",
    title: "Fix checkout retry duplicating orders",
    status: "in-progress",
    priority: "urgent",
    assignee: "Jonah Park",
    due: "Fri 9 Jan",
    detail:
      "Orders placed during a retry can appear twice. Reproduce it with the slow payment gateway, then make the idempotency key stick for the whole request.",
  },
  {
    id: "REL-224",
    title: "Confirm the backup restore before the launch freeze",
    status: "in-progress",
    priority: "high",
    assignee: "Ana Ruiz",
    due: "Fri 9 Jan",
    detail:
      "Run the restore against the staging snapshot and time it. We need a number we trust if Friday goes sideways.",
  },
  {
    id: "REL-222",
    title: "Add saved filters to the release board",
    status: "in-progress",
    priority: "high",
    assignee: "Mara Solis",
    due: "Thu 8 Jan",
    detail:
      "Saved views went down well in testing. Add them to the board so each squad keeps its own filters without changing the shared view.",
  },
  {
    id: "REL-206",
    title: "Repair the flaky search indexing test",
    status: "in-review",
    priority: "high",
    assignee: "Priya Nair",
    due: "Wed 7 Jan",
    detail:
      "The search test fails about one run in five on CI. Priya has a fix ready and is waiting on a second look before it merges.",
  },
  {
    id: "REL-218",
    title: "Write upgrade notes for workspace admins",
    status: "in-review",
    priority: "normal",
    assignee: "Ana Ruiz",
    due: "Thu 8 Jan",
    detail:
      "The draft covers new workspace roles and the changed export limit. Support needs the final wording by Thursday.",
  },
  {
    id: "REL-220",
    title: "Check invitation emails in dark mode",
    status: "backlog",
    priority: "normal",
    assignee: "Unassigned",
    due: "Fri 16 Jan",
    detail:
      "Invitation emails look washed out in dark mode. Check the preview pane and a sent copy before launch.",
  },
  {
    id: "REL-215",
    title: "Update the billing webhook retry docs",
    status: "backlog",
    priority: "low",
    assignee: "Leo Grant",
    due: "Mon 12 Jan",
    detail:
      "The webhook retry page still describes the old 2.3 timeout. Update the docs and the in-app help link together.",
  },
  {
    id: "REL-201",
    title: "Cut the 2.4 release candidate build",
    status: "done",
    priority: "high",
    assignee: "Leo Grant",
    due: "Tue 6 Jan",
    detail:
      "Release candidate built from the 2.4 branch, signed, and uploaded. Checksums are posted in the release channel.",
  },
  {
    id: "REL-209",
    title: "Publish status page copy for the launch window",
    status: "done",
    priority: "normal",
    assignee: "Mara Solis",
    due: "Mon 5 Jan",
    detail:
      "Status page copy is live for the launch window. Dates were checked against the release calendar.",
  },
];

function isTaskItem(value: unknown): value is TaskItem {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === "string" &&
    typeof item.title === "string" &&
    typeof item.status === "string" &&
    (STATUS_ORDER as string[]).includes(item.status) &&
    typeof item.priority === "string" &&
    (PRIORITY_ORDER as string[]).includes(item.priority) &&
    typeof item.assignee === "string" &&
    typeof item.due === "string" &&
    typeof item.detail === "string"
  );
}

function loadTasks(preview: boolean): TaskItem[] {
  if (preview) return SEED_TASKS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return SEED_TASKS;
    const parsed: unknown = JSON.parse(raw);
    if (
      Array.isArray(parsed) &&
      parsed.length > 0 &&
      parsed.every(isTaskItem)
    ) {
      return parsed;
    }
  } catch {
    return SEED_TASKS;
  }
  return SEED_TASKS;
}

function nextTaskId(tasks: TaskItem[]): string {
  const highest = tasks.reduce((max, task) => {
    const match = /^REL-(\d+)$/.exec(task.id);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return "REL-" + String(highest + 1).padStart(3, "0");
}

function statusOptions() {
  return STATUS_ORDER.map((key) => (
    <option key={key} value={key}>
      {STATUS_META[key].label}
    </option>
  ));
}

function assigneeOptions(includeUnassigned: boolean) {
  const names = includeUnassigned ? ["Unassigned", ...PEOPLE] : PEOPLE;
  return names.map((name) => (
    <option key={name} value={name}>
      {name}
    </option>
  ));
}

function priorityOptions() {
  return PRIORITY_ORDER.map((key) => (
    <option key={key} value={key}>
      {PRIORITY_META[key].label}
    </option>
  ));
}

export default function TaskManager({ layout, preview }: PageProps) {
  const [tasks, setTasks] = useState<TaskItem[]>(() => loadTasks(preview));
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [assigneeFilter, setAssigneeFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<string>("REL-214");
  const [showNew, setShowNew] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newAssignee, setNewAssignee] = useState("Unassigned");
  const [newPriority, setNewPriority] = useState<PriorityKey>("normal");
  const [newStatus, setNewStatus] = useState<StatusKey>("backlog");
  const [newDetail, setNewDetail] = useState("");
  const [newError, setNewError] = useState("");
  const [draftTitle, setDraftTitle] = useState(
    () => tasks.find((task) => task.id === selectedId)?.title ?? "",
  );
  const [titleError, setTitleError] = useState("");
  const [titleNotice, setTitleNotice] = useState("");
  const inspectorRef = useRef<HTMLElement>(null);
  const newTaskRef = useRef<HTMLFormElement>(null);
  const pendingEditorFocusRef = useRef(false);

  function focusEditorTitle() {
    const inspector = inspectorRef.current;
    if (!inspector) return;
    inspector.scrollIntoView({ behavior: "auto", block: "start" });
    inspector
      .querySelector<HTMLInputElement>("#tm-edit-title")
      ?.focus({ preventScroll: true });
  }

  useEffect(() => {
    const task = tasks.find((item) => item.id === selectedId);
    setDraftTitle(task?.title ?? "");
    setTitleError("");
    setTitleNotice("");
    if (pendingEditorFocusRef.current) {
      pendingEditorFocusRef.current = false;
      focusEditorTitle();
    }
    // Draft resyncs only when selection changes; valid keystrokes update the task directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  useEffect(() => {
    if (!showNew) return;
    const form = newTaskRef.current;
    form?.scrollIntoView({ behavior: "auto", block: "start" });
    form
      ?.querySelector<HTMLInputElement>("#tm-new-title")
      ?.focus({ preventScroll: true });
  }, [showNew]);

  useEffect(() => {
    if (preview) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch {
      // Storage can be unavailable in private windows. The board still works for the session.
    }
  }, [tasks, preview]);

  const selected = tasks.find((task) => task.id === selectedId) ?? null;
  const doneCount = tasks.filter((task) => task.status === "done").length;
  const inProgressCount = tasks.filter(
    (task) => task.status === "in-progress",
  ).length;
  const urgentOpen = tasks.filter(
    (task) => task.priority === "urgent" && task.status !== "done",
  ).length;

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return tasks.filter((task) => {
      if (statusFilter !== "all" && task.status !== statusFilter) return false;
      if (assigneeFilter !== "all" && task.assignee !== assigneeFilter)
        return false;
      if (!needle) return true;
      const haystack = [
        task.id,
        task.title,
        task.assignee,
        task.detail,
        STATUS_META[task.status].label,
        PRIORITY_META[task.priority].label,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [tasks, query, statusFilter, assigneeFilter]);

  const filtersActive =
    query.trim() !== "" || statusFilter !== "all" || assigneeFilter !== "all";

  function clearFilters() {
    setQuery("");
    setStatusFilter("all");
    setAssigneeFilter("all");
  }

  function selectTask(id: string) {
    if (id === selectedId) {
      focusEditorTitle();
      return;
    }
    pendingEditorFocusRef.current = true;
    setSelectedId(id);
  }

  function clearSelection() {
    pendingEditorFocusRef.current = false;
    setSelectedId("");
    setTitleError("");
    setTitleNotice("");
  }

  function restoreTitle() {
    if (!selected) return;
    setDraftTitle(selected.title);
    setTitleError("");
    setTitleNotice("Blank title not saved. Restored the previous title.");
  }

  function handleTitleChange(value: string) {
    setTitleNotice("");
    setDraftTitle(value);
    if (!value.trim()) {
      setTitleError("Give the task a title.");
      return;
    }
    setTitleError("");
    if (selected && value !== selected.title) {
      updateTask(selected.id, { title: value });
    }
  }

  function resetNewTask() {
    setNewTitle("");
    setNewAssignee("Unassigned");
    setNewPriority("normal");
    setNewStatus("backlog");
    setNewDetail("");
    setNewError("");
  }

  function updateTask(id: string, patch: Partial<TaskItem>) {
    if (preview) return;
    setTasks((current) =>
      current.map((task) => (task.id === id ? { ...task, ...patch } : task)),
    );
  }

  function toggleDone(task: TaskItem) {
    updateTask(task.id, {
      status: task.status === "done" ? "in-progress" : "done",
    });
  }

  function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preview) return;
    const title = newTitle.trim();
    if (!title) {
      setNewError("Give the task a title.");
      return;
    }
    const task: TaskItem = {
      id: nextTaskId(tasks),
      title,
      status: newStatus,
      priority: newPriority,
      assignee: newAssignee,
      due: "Fri 16 Jan",
      detail:
        newDetail.trim() ||
        "No details added yet. Open the task to add context for the next person.",
    };
    setTasks((current) => [task, ...current]);
    resetNewTask();
    setShowNew(false);
    clearFilters();
    selectTask(task.id);
  }

  function renderToggle(task: TaskItem) {
    const done = task.status === "done";
    return (
      <Button
        variant="quiet"
        className="qp-tm-toggle"
        icon={done ? <Check size={15} /> : <Circle size={15} />}
        aria-label={done ? "Reopen " + task.id : "Mark " + task.id + " done"}
        aria-pressed={done}
        title={done ? "Reopen " + task.id : "Mark " + task.id + " done"}
        onClick={() => toggleDone(task)}
      />
    );
  }

  function renderRow(task: TaskItem) {
    const closed = task.status === "done";
    return (
      <div
        key={task.id}
        className={
          "qp-tm-row" + (selectedId === task.id ? " qp-tm-row--selected" : "")
        }
      >
        {renderToggle(task)}
        <button
          type="button"
          className="qp-tm-rowmain"
          aria-current={selectedId === task.id ? "true" : undefined}
          onClick={() => selectTask(task.id)}
        >
          <span
            className={
              "qp-tm-rowtitle" + (closed ? " qp-tm-rowtitle--done" : "")
            }
          >
            {task.title}
          </span>
          <span className="qp-tm-rowmeta">
            {task.id} · {task.detail}
          </span>
        </button>
        <Badge
          tone={PRIORITY_META[task.priority].tone}
          className="qp-tm-priority"
        >
          <Flag size={11} aria-hidden="true" />{" "}
          {PRIORITY_META[task.priority].label}
        </Badge>
        <span className="qp-tm-assignee">
          <Avatar name={task.assignee} className="qp-tm-avatar" />
          <span className="qp-tm-assigneename">{task.assignee}</span>
        </span>
        <span className="qp-tm-due">
          <CalendarDays size={13} aria-hidden="true" /> {task.due}
        </span>
        <ChevronRight size={16} className="qp-tm-chevron" aria-hidden="true" />
      </div>
    );
  }

  function renderCard(task: TaskItem) {
    const closed = task.status === "done";
    return (
      <div
        key={task.id}
        className={
          "qp-tm-card" + (selectedId === task.id ? " qp-tm-card--selected" : "")
        }
      >
        <div className="qp-tm-cardtop">
          <span className="qp-tm-id">{task.id}</span>
          <Badge tone={PRIORITY_META[task.priority].tone}>
            <Flag size={11} aria-hidden="true" />{" "}
            {PRIORITY_META[task.priority].label}
          </Badge>
          {renderToggle(task)}
        </div>
        <button
          type="button"
          className="qp-tm-cardmain"
          aria-current={selectedId === task.id ? "true" : undefined}
          onClick={() => selectTask(task.id)}
        >
          <span
            className={
              "qp-tm-cardtitle" + (closed ? " qp-tm-cardtitle--done" : "")
            }
          >
            {task.title}
          </span>
          <span className="qp-tm-carddetail">{task.detail}</span>
        </button>
        <div className="qp-tm-cardfoot">
          <span className="qp-tm-assignee">
            <Avatar name={task.assignee} className="qp-tm-avatar" />
            <span className="qp-tm-assigneename">{task.assignee}</span>
          </span>
          <span className="qp-tm-due">
            <CalendarDays size={13} aria-hidden="true" /> {task.due}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="qp-tm" data-layout={layout}>
      <div className="qp-top">
        <div className="qp-tm-heading">
          <p className="qp-eyebrow">Relay · Release 2.4</p>
          <Heading level={1}>Release plan</Heading>
          <p className="qp-tm-sub">
            {doneCount} of {tasks.length} tasks done. Release review on Friday
            at 10:00.
          </p>
        </div>
        <div className="qp-actions">
          <Button
            icon={<Plus size={15} />}
            aria-expanded={showNew}
            onClick={() => setShowNew((open) => !open)}
          >
            New task
          </Button>
        </div>
      </div>

      <div className="qp-tm-body">
        <div className="qp-tm-progress qp-panel">
          <Progress
            label="Release progress"
            value={doneCount}
            max={tasks.length}
            showValue
            className="qp-tm-progressbar"
          />
          <p className="qp-tm-stats">
            <span>{inProgressCount} in progress</span>
            <span aria-hidden="true">·</span>
            <span>{urgentOpen} urgent and open</span>
            <span aria-hidden="true">·</span>
            <span>
              {tasks.filter((task) => task.assignee === "Unassigned").length}{" "}
              unassigned
            </span>
          </p>
        </div>

        <section className="qp-tm-toolbar qp-panel" aria-label="Task filters">
          <div className="qp-tm-search">
            <TextField
              label="Search tasks"
              type="search"
              placeholder="Search title, ID, or person"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <SelectField
            id="tm-status-filter"
            label="Status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="all">All statuses</option>
            {statusOptions()}
          </SelectField>
          <SelectField
            id="tm-assignee-filter"
            label="Assignee"
            value={assigneeFilter}
            onChange={(event) => setAssigneeFilter(event.target.value)}
          >
            <option value="all">All assignees</option>
            {assigneeOptions(true)}
          </SelectField>
          <div className="qp-tm-toolbarend">
            <p className="qp-tm-count" aria-live="polite">
              Showing {filtered.length} of {tasks.length} tasks
            </p>
            {filtersActive ? (
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : null}
          </div>
        </section>

        {showNew ? (
          <form
            ref={newTaskRef}
            className="qp-tm-new qp-panel"
            aria-label="New task"
            onSubmit={createTask}
            noValidate
          >
            <Heading level={2}>New task</Heading>
            <div className="qp-tm-newgrid">
              <div className="qp-tm-span2">
                <TextField
                  id="tm-new-title"
                  label="Task title"
                  placeholder="Fix the mobile sign-in loop"
                  value={newTitle}
                  error={newError}
                  required
                  onChange={(event) => {
                    setNewError("");
                    setNewTitle(event.target.value);
                  }}
                />
              </div>
              <SelectField
                label="Assign to"
                value={newAssignee}
                onChange={(event) => setNewAssignee(event.target.value)}
              >
                {assigneeOptions(true)}
              </SelectField>
              <SelectField
                label="Priority"
                value={newPriority}
                onChange={(event) =>
                  setNewPriority(event.target.value as PriorityKey)
                }
              >
                {priorityOptions()}
              </SelectField>
              <SelectField
                id="tm-new-status"
                label="Status"
                value={newStatus}
                onChange={(event) =>
                  setNewStatus(event.target.value as StatusKey)
                }
              >
                {statusOptions()}
              </SelectField>
              <div className="qp-tm-span2">
                <Textarea
                  label="Details"
                  placeholder="What needs to happen, and how will we know it is done?"
                  rows={3}
                  defaultValue={newDetail}
                  onChange={(event) => setNewDetail(event.target.value)}
                />
              </div>
            </div>
            <div className="qp-actions">
              <Button type="submit" icon={<Plus size={15} />}>
                Create task
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setShowNew(false);
                  resetNewTask();
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        ) : null}

        <div className="qp-tm-workspace">
          <div className="qp-tm-main">
            {filtered.length === 0 ? (
              <div className="qp-tm-empty qp-panel">
                <EmptyState
                  title="No tasks match those filters"
                  detail="Try a different search, or clear the filters to see the whole release plan again."
                  icon={<SearchX size={22} />}
                  actionLabel="Clear filters"
                  announce
                  onAction={clearFilters}
                />
              </div>
            ) : layout !== "board" ? (
              STATUS_ORDER.map((status) => {
                const group = filtered.filter((task) => task.status === status);
                if (group.length === 0) return null;
                return (
                  <section
                    key={status}
                    className="qp-tm-group"
                    aria-label={STATUS_META[status].label}
                  >
                    <div className="qp-tm-grouphead">
                      <Status
                        label={STATUS_META[status].label}
                        tone={STATUS_META[status].tone}
                      />
                      <Badge>{group.length}</Badge>
                    </div>
                    <div className="qp-tm-rows qp-panel">
                      {group.map((task) => renderRow(task))}
                    </div>
                  </section>
                );
              })
            ) : (
              <div className="qp-tm-board">
                {STATUS_ORDER.map((status) => {
                  const column = filtered.filter(
                    (task) => task.status === status,
                  );
                  return (
                    <section
                      key={status}
                      className="qp-tm-column qp-panel"
                      aria-label={STATUS_META[status].label}
                    >
                      <div className="qp-tm-grouphead">
                        <Status
                          label={STATUS_META[status].label}
                          tone={STATUS_META[status].tone}
                        />
                        <Badge>{column.length}</Badge>
                      </div>
                      {column.length > 0 ? (
                        column.map((task) => renderCard(task))
                      ) : (
                        <p className="qp-tm-columnempty">
                          No tasks in {STATUS_META[status].label}
                        </p>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </div>

          <section
            ref={inspectorRef}
            className="qp-tm-inspector qp-panel"
            aria-label="Task details"
          >
            {selected ? (
              <>
                <div className="qp-tm-inspectorhead">
                  <span className="qp-tm-id">{selected.id}</span>
                  <Status
                    label={STATUS_META[selected.status].label}
                    tone={STATUS_META[selected.status].tone}
                    live
                  />
                  <Button
                    variant="quiet"
                    className="qp-tm-close"
                    icon={<X size={15} />}
                    aria-label="Clear selection"
                    title="Clear selection"
                    onClick={clearSelection}
                  />
                </div>
                <Heading level={2} className="qp-tm-editortitle">
                  {selected.title}
                </Heading>
                <div className="qp-tm-editorfields">
                  <TextField
                    id="tm-edit-title"
                    className="qp-tm-span2"
                    label="Title"
                    value={draftTitle}
                    error={titleError}
                    hint={titleError ? undefined : titleNotice || undefined}
                    onChange={(event) => handleTitleChange(event.target.value)}
                    onBlur={() => {
                      if (!draftTitle.trim()) restoreTitle();
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Escape" && !draftTitle.trim())
                        restoreTitle();
                    }}
                  />
                  <SelectField
                    id="tm-edit-status"
                    label="Status"
                    value={selected.status}
                    onChange={(event) =>
                      updateTask(selected.id, {
                        status: event.target.value as StatusKey,
                      })
                    }
                  >
                    {statusOptions()}
                  </SelectField>
                  <SelectField
                    id="tm-edit-assignee"
                    label="Assignee"
                    value={selected.assignee}
                    onChange={(event) =>
                      updateTask(selected.id, { assignee: event.target.value })
                    }
                  >
                    {assigneeOptions(true)}
                  </SelectField>
                  <SelectField
                    label="Priority"
                    value={selected.priority}
                    onChange={(event) =>
                      updateTask(selected.id, {
                        priority: event.target.value as PriorityKey,
                      })
                    }
                  >
                    {priorityOptions()}
                  </SelectField>
                  <TextField
                    label="Due"
                    value={selected.due}
                    onChange={(event) =>
                      updateTask(selected.id, { due: event.target.value })
                    }
                  />
                  <Textarea
                    className="qp-tm-span2"
                    label="Details"
                    rows={3}
                    key={selected.id}
                    defaultValue={selected.detail}
                    onChange={(event) =>
                      updateTask(selected.id, { detail: event.target.value })
                    }
                  />
                </div>
                <div className="qp-actions">
                  {selected.status === "done" ? (
                    <Button
                      variant="secondary"
                      icon={<Circle size={15} />}
                      onClick={() =>
                        updateTask(selected.id, { status: "in-progress" })
                      }
                    >
                      Reopen task
                    </Button>
                  ) : (
                    <Button
                      icon={<Check size={15} />}
                      onClick={() =>
                        updateTask(selected.id, { status: "done" })
                      }
                    >
                      Mark done
                    </Button>
                  )}
                </div>
                {selected.status === "done" ? (
                  <p className="qp-tm-closednote">
                    This task is done. It stays in the Done group and counts
                    toward release progress in both views.
                  </p>
                ) : null}
              </>
            ) : (
              <EmptyState
                title="Select a task"
                detail="Pick a row or a card to see its owner, priority, and notes here. Changes save straight away."
                icon={<SearchX size={22} />}
              />
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
