import { useState } from "react";
import { Plus } from "lucide-react";
import { Avatar, Button, Card, Heading, Inline, Stack } from "../ui";

const names = [
  "Maya Chen",
  "Alex Rivera",
  "Jules Kim",
  "Jordan Diaz",
  "Sam Park",
];
export default function Actions() {
  const [count, setCount] = useState(3);
  return (
    <Card>
      <Stack>
        <Heading>Reviewers</Heading>
        <Inline>
          {names.slice(0, count).map((name) => (
            <Avatar name={name} key={name} />
          ))}
        </Inline>
        <Inline>
          <Button
            icon={<Plus />}
            disabled={count === names.length}
            onClick={() => setCount(count + 1)}
          >
            Add reviewer
          </Button>
          <Button
            variant="secondary"
            disabled={count === 0}
            onClick={() => setCount(count - 1)}
          >
            Remove last
          </Button>
          <Button
            variant="quiet"
            disabled={count === 3}
            onClick={() => setCount(3)}
          >
            Reset
          </Button>
        </Inline>
      </Stack>
    </Card>
  );
}
