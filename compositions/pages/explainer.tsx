import { useEffect, useId, useRef, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import {
  Accordion,
  Alert,
  Badge,
  Button,
  Card,
  Heading,
  NavItem,
  Progress,
  Status,
  Workflow,
} from "@zpyoung/quirk-ui";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Clock,
  Pencil,
  Play,
  Timer,
} from "lucide-react";
import type { PageProps } from "../catalog";
import { WORKFLOW_KIND_LABELS } from "@zpyoung/quirk-core";
import { initialSteps, pipelineTitle } from "../pipeline";
import "./explainer.css";

const SECTIONS: readonly { slug: string; label: string }[] = [
  { slug: "start", label: "Start here" },
  { slug: "pipeline", label: "The pipeline" },
  { slug: "checks", label: "Parallel checks" },
  { slug: "preview", label: "Preview, then publish" },
  { slug: "run", label: "See it run" },
];
// Stage times from the v2.4.0 run below. Tag to publish: 9m 02s.
const TIMINGS: Record<string, string> = {
  tag: "5 seconds",
  build: "2m 48s",
  test: "3m 42s",
  types: "1m 54s",
  preview: "32s after the checks",
  publish: "1m 55s after preview",
};
const LOG_LINES: readonly string[] = [
  "09:14:02  tag      v2.4.0 created on main",
  "09:14:07  build    started for relay-2.4.0",
  "09:16:55  build    package ready (2m 48s)",
  "09:16:55  checks   tests and types started in parallel",
  "09:18:49  types    passed (1m 54s)",
  "09:20:37  tests    passed, 1,240 tests (3m 42s)",
  "09:21:09  preview  preview.relay.example/v2.4.0",
  "09:23:04  publish  v2.4.0 live (9m 02s after tag)",
];
function Section({
  index,
  kicker,
  title,
  id,
  headingId,
  sectionRef,
  children,
}: {
  index: string;
  kicker: string;
  title: string;
  id: string;
  headingId: string;
  sectionRef: (el: HTMLElement | null) => void;
  children: ReactNode;
}) {
  return (
    <section
      ref={sectionRef}
      id={id}
      aria-labelledby={headingId}
      tabIndex={-1}
      className="qp-explainer__section"
    >
      <div className="qp-explainer__section-head">
        <span className="qp-explainer__section-index" aria-hidden="true">
          {index}
        </span>
        <div>
          <p className="qp-explainer__kicker">{kicker}</p>
          <Heading level={2} id={headingId} className="qp-explainer__h2">
            {title}
          </Heading>
        </div>
      </div>
      {children}
    </section>
  );
}
export default function ExplainerPage({
  layout,
  preview,
  openPage,
}: PageProps) {
  const inlineOutline = layout === "inline-outline";
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const sectionId = (slug: string) => "qp-explainer-" + uid + "-" + slug;
  const headingId = (slug: string) => "qp-explainer-h-" + uid + "-" + slug;
  const [activeSlug, setActiveSlug] = useState<string>(
    SECTIONS[0]?.slug ?? "start",
  );
  const [selectedId, setSelectedId] = useState("build");
  const rootRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef(new Map<string, HTMLElement>());
  const stageIndex = Math.max(
    0,
    initialSteps.findIndex((s) => s.id === selectedId),
  );
  const stage = initialSteps[stageIndex] ?? initialSteps[0];
  const prevStep = initialSteps[stageIndex - 1];
  const nextStep = initialSteps[stageIndex + 1];
  const parallelIds = initialSteps.reduce<string[]>((acc, s) => {
    if (s.next && s.next.length > 1) acc.push(...s.next);
    return acc;
  }, []);
  const nextLabels = (stage.next ?? [])
    .map((id) => initialSteps.find((s) => s.id === id)?.label ?? id)
    .join(", ");
  const setSectionRef = (slug: string) => (el: HTMLElement | null) => {
    if (el) sectionRefs.current.set(slug, el);
    else sectionRefs.current.delete(slug);
  };
  const scrollToSection = (slug: string) => {
    const el = sectionRefs.current.get(slug);
    if (!el) return;
    setActiveSlug(slug);
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    el.scrollIntoView({
      behavior: preview || reduceMotion ? "auto" : "smooth",
      block: "start",
    });
    el.focus({ preventScroll: true });
  };
  const goToSection = (slug: string) => (event: MouseEvent) => {
    event.preventDefault();
    scrollToSection(slug);
  };
  const openLiveRun = () => {
    if (!preview) openPage?.("workflow-status");
  };
  const openEditor = () => {
    if (!preview) openPage?.("workflow-editor");
  };
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let scroller: HTMLElement | null = root.parentElement;
    while (scroller) {
      const overflow = window.getComputedStyle(scroller).overflowY;
      if (
        overflow === "auto" ||
        overflow === "scroll" ||
        overflow === "overlay"
      )
        break;
      scroller = scroller.parentElement;
    }
    const target: HTMLElement | Window = scroller ?? window;
    const update = () => {
      const top = scroller ? scroller.getBoundingClientRect().top : 0;
      let current: string = SECTIONS[0]?.slug ?? "start";
      for (const section of SECTIONS) {
        const el = sectionRefs.current.get(section.slug);
        if (el && el.getBoundingClientRect().top <= top + 160)
          current = section.slug;
      }
      const last = SECTIONS[SECTIONS.length - 1];
      if (
        scroller &&
        scroller.scrollTop + scroller.clientHeight >=
          scroller.scrollHeight - 8 &&
        last
      )
        current = last.slug;
      setActiveSlug(current);
    };
    target.addEventListener("scroll", update, { passive: true });
    update();
    return () => target.removeEventListener("scroll", update);
  }, []);
  const railOutline = (
    <nav className="qp-explainer__rail" aria-label="On this page">
      <p className="qp-explainer__rail-label">On this page</p>
      <div className="qp-explainer__rail-list">
        {SECTIONS.map((section, i) => (
          <NavItem
            key={section.slug}
            href={"#" + sectionId(section.slug)}
            className="qp-explainer__rail-link"
            aria-current={activeSlug === section.slug ? "location" : undefined}
            onClick={goToSection(section.slug)}
          >
            <span className="qp-explainer__rail-num" aria-hidden="true">
              {i + 1}
            </span>
            {section.label}
          </NavItem>
        ))}
      </div>
    </nav>
  );
  const inlineOutlineNav = (
    <nav className="qp-explainer__inline-outline" aria-label="On this page">
      <p className="qp-explainer__rail-label">On this page</p>
      <ol className="qp-explainer__inline-list">
        {SECTIONS.map((section, i) => (
          <li key={section.slug}>
            <a
              href={"#" + sectionId(section.slug)}
              className="qp-explainer__inline-link"
              aria-current={
                activeSlug === section.slug ? "location" : undefined
              }
              onClick={goToSection(section.slug)}
            >
              <span className="qp-explainer__inline-num" aria-hidden="true">
                {i + 1}
              </span>
              {section.label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
  return (
    <div ref={rootRef} className="qp-explainer" data-layout={layout}>
      <div className="qp-explainer__shell">
        {inlineOutline ? null : railOutline}
        <div className="qp-explainer__main">
          <div className="qp-explainer__hero">
            <p className="qp-explainer__eyebrow">
              <BookOpen size={14} aria-hidden="true" /> Relay handbook · Release
              guide
            </p>
            <Heading level={1} className="qp-explainer__title">
              How a release moves through Relay
            </Heading>
            <p className="qp-explainer__lede">
              What happens between tagging a commit and shipping it? Follow the
              package Maya built for v2.4.0, from the first check to the preview
              Jon approved.
            </p>
            <div className="qp-explainer__meta">
              <Badge tone="neutral">Six stages</Badge>
              <Status label="v2.4.0 shipped in 9 minutes" tone="success" />
              <span className="qp-explainer__meta-item">
                <Timer size={14} aria-hidden="true" /> About a 3 minute read
              </span>
            </div>
            <div className="qp-explainer__hero-actions">
              <Button
                variant="primary"
                icon={<Play size={16} />}
                onClick={openLiveRun}
              >
                Open the live run
              </Button>
            </div>
          </div>
          {inlineOutline ? inlineOutlineNav : null}
          <Section
            index="1"
            kicker="Start here"
            title="One release, six stages"
            id={sectionId("start")}
            headingId={headingId("start")}
            sectionRef={setSectionRef("start")}
          >
            <p className="qp-explainer__p">
              Maya tagged the commit that added settings export. The build read
              the version from that tag and stamped it on the package. Every
              check after that ran against the same package.
            </p>
            <Alert tone="info" className="qp-explainer__callout">
              <strong>Start with the first failed step.</strong> If tests fail
              and the preview never starts, open the test log. The preview is
              waiting for a package that passed both checks.
            </Alert>
          </Section>
          <Section
            index="2"
            kicker="The pipeline"
            title="Walk through v2.4.0"
            id={sectionId("pipeline")}
            headingId={headingId("pipeline")}
            sectionRef={setSectionRef("pipeline")}
          >
            <p className="qp-explainer__p">
              Six stages, one fork. Tests and types start together after the
              build; everything else runs in order. Pick a stage to see what it
              does in the v2.4.0 run.
            </p>
            <Card className="qp-explainer__diagram-card">
              <div className="qp-explainer__diagram-head">
                <div>
                  <p className="qp-explainer__kicker">Relay v2.4.0, as drawn</p>
                  <Heading level={3} className="qp-explainer__diagram-title">
                    {pipelineTitle}
                  </Heading>
                </div>
                <Badge tone="success">Shipped in 9 minutes</Badge>
              </div>
              <Workflow
                label="Release pipeline for Relay v2.4.0"
                steps={initialSteps}
                className="qp-explainer__workflow"
              />
              <p className="qp-explainer__diagram-note">
                Tests and types start together after the build. Preview waits
                for both, and publish copies the previewed package rather than
                building a new one.
              </p>
            </Card>
            <Card className="qp-explainer__explorer-card">
              <div className="qp-explainer__explorer">
                <div
                  className="qp-explainer__stage-list"
                  role="group"
                  aria-label="Release stages"
                >
                  {initialSteps.map((step, i) => (
                    <button
                      key={step.id}
                      type="button"
                      className="qp-explainer__stage-btn"
                      aria-current={step.id === stage.id ? "step" : undefined}
                      onClick={() => setSelectedId(step.id)}
                    >
                      <span
                        className="qp-explainer__stage-num"
                        aria-hidden="true"
                      >
                        {i + 1}
                      </span>
                      <span className="qp-explainer__stage-btn-text">
                        <span className="qp-explainer__stage-btn-title">
                          {step.label}
                        </span>
                        <span className="qp-explainer__stage-btn-kind">
                          {WORKFLOW_KIND_LABELS[step.kind]}
                          {parallelIds.includes(step.id)
                            ? " · parallel"
                            : ""} · {TIMINGS[step.id]}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
                <div className="qp-explainer__stage-detail" aria-live="polite">
                  <div className="qp-explainer__stage-detail-head">
                    <Heading level={3} className="qp-explainer__stage-title">
                      {stage.label}
                    </Heading>
                    <Badge
                      tone={
                        stage.kind === "end"
                          ? "success"
                          : stage.kind === "start"
                            ? "info"
                            : "neutral"
                      }
                    >
                      {WORKFLOW_KIND_LABELS[stage.kind]}
                    </Badge>
                  </div>
                  <p className="qp-explainer__stage-meta">
                    <Clock size={14} aria-hidden="true" />
                    {TIMINGS[stage.id]} in the v2.4.0 run
                    {parallelIds.includes(stage.id)
                      ? " · runs in parallel"
                      : ""}
                  </p>
                  <p className="qp-explainer__p">{stage.detail}</p>
                  <p className="qp-explainer__stage-next">
                    <strong>Next:</strong> {nextLabels || "end of the pipeline"}
                  </p>
                  <Progress
                    className="qp-explainer__stage-progress"
                    label={
                      "Stage " +
                      (stageIndex + 1) +
                      " of " +
                      initialSteps.length +
                      ": " +
                      stage.label
                    }
                    value={stageIndex + 1}
                    max={initialSteps.length}
                  />
                  <div className="qp-explainer__stage-nav">
                    <Button
                      variant="secondary"
                      icon={<ArrowLeft size={15} />}
                      disabled={!prevStep}
                      onClick={() => prevStep && setSelectedId(prevStep.id)}
                    >
                      Previous stage
                    </Button>
                    <Button
                      variant="primary"
                      icon={<ArrowRight size={15} />}
                      disabled={!nextStep}
                      onClick={() => nextStep && setSelectedId(nextStep.id)}
                    >
                      Next stage
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          </Section>
          <Section
            index="3"
            kicker="Parallel checks"
            title="Why the checks run together"
            id={sectionId("checks")}
            headingId={headingId("checks")}
            sectionRef={setSectionRef("checks")}
          >
            <p className="qp-explainer__p">
              Both checks run against the same package the build just made.
              Tests ask whether the app behaves as expected. Types ask whether
              the code agrees with itself about shapes and signatures. Neither
              needs the other to finish first, so Relay runs them at the same
              time.
            </p>
            <p className="qp-explainer__p">
              In the v2.4.0 run, types finished in 1m 54s and tests in 3m 42s.
              Running them one after another would have added almost two
              minutes. Running them together saved that time and lost nothing,
              because preview still waited for both.
            </p>
            <Alert tone="warning" className="qp-explainer__callout">
              <strong>One green row is not a green release.</strong> Preview
              deploys only after tests and types have both passed. If the slower
              check is still running, Relay waits.
            </Alert>
          </Section>
          <Section
            index="4"
            kicker="Preview, then publish"
            title="Preview first, publish second"
            id={sectionId("preview")}
            headingId={headingId("preview")}
            sectionRef={setSectionRef("preview")}
          >
            <p className="qp-explainer__p">
              Preview is the tested package on staging, at a link anyone on the
              team can open. Jon signed in, exported his settings and opened the
              file. It took about a minute, and it covered the thing automated
              checks do badly: a person noticing that something feels off.
            </p>
            <p className="qp-explainer__p">
              Publish copies that same package to production. There is no
              rebuild at the end, so what Jon checked is what customers got. If
              preview had turned up a real problem, Maya would have tagged
              v2.4.1 and run the whole pipeline again.
            </p>
          </Section>
          <Section
            index="5"
            kicker="See it run"
            title="Reading a run"
            id={sectionId("run")}
            headingId={headingId("run")}
            sectionRef={setSectionRef("run")}
          >
            <p className="qp-explainer__p">
              The run page shows the same stages with timings and the log below.
              Pause it when a person needs to step in. Rerun a single stage when
              the workflow is right and something around it failed. Edit the
              workflow only when the stages themselves are wrong for the next
              release.
            </p>
            <Accordion
              className="qp-explainer__accordion"
              defaultValue={["log"]}
              collapsible
              items={[
                {
                  value: "log",
                  title: "What you see in the run log",
                  content: (
                    <div>
                      <div
                        className="qp-explainer__log"
                        role="region"
                        aria-label="Example run log for Relay v2.4.0"
                      >
                        {LOG_LINES.map((line) => (
                          <p key={line} className="qp-explainer__log-line">
                            {line}
                          </p>
                        ))}
                      </div>
                      <p className="qp-explainer__p">
                        Types finished first and preview still waited for the
                        tests. That wait is the point of the parallel pair:
                        faster overall, with nothing deployed until both checks
                        pass. Tag to publish was 9m 02s.
                      </p>
                    </div>
                  ),
                },
                {
                  value: "rerun",
                  title: "Rerun a stage, or edit the workflow?",
                  content: (
                    <div>
                      <p className="qp-explainer__p">
                        Rerun when the workflow is right. A bad credential, a
                        flaky test or a staging box that restarted will stop a
                        stage without meaning the package is wrong. Passed
                        stages are not repeated.
                      </p>
                      <p className="qp-explainer__p">
                        Edit when the stages are wrong. Add a check before
                        preview, or move one into parallel, and the next tagged
                        release picks the change up.
                      </p>
                    </div>
                  ),
                },
              ]}
            />
            <Card className="qp-explainer__closing">
              <Heading level={3} className="qp-explainer__closing-title">
                Change the pipeline, or just watch the next run
              </Heading>
              <p className="qp-explainer__p">
                Open the editor to rename a stage, add a check, or change what
                runs in parallel. The live run is where you see those changes
                play out, stage by stage.
              </p>
              <div className="qp-explainer__closing-actions">
                <Button
                  variant="secondary"
                  icon={<Pencil size={15} />}
                  onClick={openEditor}
                >
                  Open the workflow editor
                </Button>
              </div>
              <p className="qp-explainer__closing-note">
                In this playground both pages are local. Editing the graph here
                does not touch a real release.
              </p>
            </Card>
          </Section>
        </div>
      </div>
    </div>
  );
}
