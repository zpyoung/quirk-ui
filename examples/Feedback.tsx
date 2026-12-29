import { useState } from "react";
import {
  Alert,
  Badge,
  Card,
  Heading,
  Inline,
  SegmentedControl,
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

export default function Feedback() {
  const [state, setState] = useState("ready");
  const build = builds.find((b) => b.value === state)!;
  return (
    <Card>
      <Inline>
        <Heading>Release checks</Heading>
        <Badge tone={build.tone}>{build.label}</Badge>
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
        onChange={setState}
      />
      <Alert tone={build.tone}>{build.message}</Alert>
    </Card>
  );
}
