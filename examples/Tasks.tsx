import { useState } from "react";
import { Plus } from "lucide-react";
import {
  Alert,
  Button,
  Card,
  Heading,
  Inline,
  SelectField,
  Stack,
  Switch,
  TextField,
} from "../ui";

export default function Tasks() {
  const [name, setName] = useState("");
  const [priority, setPriority] = useState("Normal");
  const [owner, setOwner] = useState("Unassigned");
  const [remind, setRemind] = useState(true);
  const [error, setError] = useState("");
  const [tasks, setTasks] = useState<string[]>([]);
  return (
    <Card>
      <Heading>New task</Heading>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) {
            setError("Enter a task name.");
            return;
          }
          setTasks([
            ...tasks,
            `${name.trim()} · ${owner} · ${priority}${remind ? " · Reminder on" : ""}`,
          ]);
          setName("");
        }}
      >
        <Stack>
          <TextField
            label="Task name"
            placeholder="Review launch copy"
            value={name}
            error={error}
            onChange={(e) => {
              setError("");
              setName(e.target.value);
            }}
          />
          <SelectField
            label="Priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
          >
            <option>Low</option>
            <option>Normal</option>
            <option>High</option>
          </SelectField>
          <SelectField
            label="Assign to"
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
          >
            <option>Unassigned</option>
            <option>Maya Chen</option>
            <option>Alex Rivera</option>
          </SelectField>
          <Switch
            checked={remind}
            onChange={(e) => setRemind(e.target.checked)}
            label="Remind me tomorrow"
          />
          <Inline>
            <Button type="submit" icon={<Plus />}>
              Add task
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setName("");
                setError("");
                setPriority("Normal");
                setOwner("Unassigned");
                setRemind(true);
              }}
            >
              Reset
            </Button>
          </Inline>
          {tasks.map((task, i) => (
            <Alert key={i} tone="success">
              {task}
            </Alert>
          ))}
        </Stack>
      </form>
    </Card>
  );
}
