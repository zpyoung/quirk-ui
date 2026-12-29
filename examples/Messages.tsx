import { useState } from "react";
import { Badge, Button, Card, Heading, InboxRow, Inline } from "../ui";

const messages = [
  {
    sender: "Maya Chen",
    subject: "Pricing page is ready for review",
    time: "9:42",
  },
  { sender: "Alex Rivera", subject: "Updated brand assets", time: "9:16" },
  {
    sender: "Jules Kim",
    subject: "Notes from the launch meeting",
    time: "8:50",
  },
];
export default function Messages() {
  const [unread, setUnread] = useState([true, true, false]);
  const count = unread.filter(Boolean).length;
  return (
    <Card>
      <Inline>
        <Heading>Team inbox</Heading>
        <Badge tone="info">{count} unread</Badge>
      </Inline>
      <div>
        {messages.map((message, i) => (
          <InboxRow
            key={message.sender}
            {...message}
            unread={unread[i]}
            onClick={() =>
              setUnread(unread.map((value, j) => (i === j ? !value : value)))
            }
          />
        ))}
      </div>
      <Inline>
        <Button
          variant="secondary"
          disabled={!count}
          onClick={() => setUnread(messages.map(() => false))}
        >
          Mark all as read
        </Button>
      </Inline>
    </Card>
  );
}
