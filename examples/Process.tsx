import { Workflow } from "../ui";

export default function Process() {
  return (
    <Workflow
      label="Order routing"
      steps={[
        { id: "order", label: "New order", kind: "start", next: ["stock"] },
        {
          id: "stock",
          label: "In stock?",
          kind: "decision",
          next: ["reserve", "transfer"],
        },
        {
          id: "reserve",
          label: "Reserve locally",
          kind: "action",
          next: ["ship"],
        },
        {
          id: "transfer",
          label: "Transfer stock",
          kind: "action",
          next: ["ship"],
        },
        { id: "ship", label: "Ship order", kind: "end" },
      ]}
    />
  );
}
