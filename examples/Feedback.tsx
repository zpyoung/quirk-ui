import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Heading,
  Inline,
  SegmentedControl,
  Status,
  type Tone,
} from "../ui";

const builds: { value: string; label: string; tone: Tone; message: string }[] =
  [
    {
      value: "ready",
      label: "Ready",
      tone: "success",
      message: "All checks passed. The release is ready to ship.",
    },
    {
      value: "held",
      label: "On hold",
      tone: "warning",
      message: "One reviewer still needs to approve the release.",
    },
    {
      value: "failed",
      label: "Failed",
      tone: "danger",
      message: "The build failed. Check the test report before retrying.",
    },
  ];

type ReleaseResult = { kind: "success" | "failed"; message: string };

export default function Feedback() {
  const [state, setState] = useState("ready");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ReleaseResult | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const build = builds.find((b) => b.value === state)!;
  const statusLabel =
    result?.kind === "success"
      ? "Released"
      : result?.kind === "failed"
        ? "Failed"
        : build.label;
  const statusTone: Tone = result
    ? result.kind === "success"
      ? "success"
      : "danger"
    : build.tone;
  function release() {
    if (pending || state === "held") return;
    setPending(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setPending(false);
      setResult(
        state === "ready"
          ? {
              kind: "success",
              message: "Release shipped. Version 1.0 is now live.",
            }
          : {
              kind: "failed",
              message:
                "Release failed. Check the test report, fix the build, then retry.",
            },
      );
    }, 1000);
  }
  return (
    <Card>
      <Inline>
        <Heading>Release checks</Heading>
        <Status label={statusLabel} tone={statusTone} pending={pending} live />
      </Inline>
      <Inline>
        <Badge tone={state === "failed" ? "danger" : "success"}>
          {state === "failed" ? "1 test failed" : "12 tests passed"}
        </Badge>
        <Badge tone={state === "held" ? "warning" : "neutral"}>
          {state === "held" ? "1 of 2 approvals" : "2 of 2 approvals"}
        </Badge>
      </Inline>
      <SegmentedControl
        label="Build status"
        options={builds}
        value={state}
        disabled={pending}
        onChange={(value) => {
          setState(value);
          setResult(null);
        }}
      />
      <Alert tone={result ? statusTone : build.tone}>
        {result ? result.message : build.message}
      </Alert>
      <Inline>
        <Button pending={pending} disabled={state === "held"} onClick={release}>
          {result?.kind === "failed" || state === "failed"
            ? "Retry release"
            : "Ship release"}
        </Button>
      </Inline>
    </Card>
  );
}
