import { useId, useRef, useState, type RefObject } from "react";
import { Download, MessageSquarePlus } from "lucide-react";
import { commentLimit } from "./comments";
import "./comment.css";

// Keep typing local: re-rendering the paired previews on each keystroke can
// reload imported screens. The voting action reads the textarea directly.
export default function ChoiceComment({
  inputRef,
}: {
  inputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const hint = useId();

  function cancel() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div className="choice-comment">
      <button
        type="button"
        ref={trigger}
        aria-expanded={open}
        onClick={() => (open ? cancel() : setOpen(true))}
      >
        {!open && <MessageSquarePlus aria-hidden="true" />}
        {open ? "Cancel comment" : "Add comment"}
      </button>
      {open && (
        <>
          <textarea
            ref={inputRef}
            autoFocus
            rows={2}
            maxLength={commentLimit}
            aria-label="Choice comment"
            aria-describedby={hint}
            placeholder="What makes one option work better?"
            onKeyDown={(event) => {
              if (event.key === "Escape" && !event.nativeEvent.isComposing)
                cancel();
            }}
          />
          <span id={hint}>
            Choose an option to save this comment with your selection.
          </span>
        </>
      )}
    </div>
  );
}

type Entry = { topic: string; choice: string; comment: string };

export function ChoiceComments({ entries }: { entries: Entry[] }) {
  if (!entries.length) return null;
  function download() {
    const blob = new Blob([JSON.stringify(entries, null, 2)], {
      type: "application/json",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "quirk-choice-comments.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <details className="choice-comments">
      <summary>Choice comments ({entries.length})</summary>
      <ol>
        {entries.map(({ topic, choice, comment }, index) => (
          <li key={index}>
            <strong>
              {topic} · {choice}
            </strong>
            <p dir="auto">{comment}</p>
          </li>
        ))}
      </ol>
      <button type="button" onClick={download}>
        <Download aria-hidden="true" /> Export comments
      </button>
    </details>
  );
}
