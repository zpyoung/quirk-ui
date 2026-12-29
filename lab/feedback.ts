import type { StudyGroup } from "./types";

export const feedback: StudyGroup = {
  name: "Feedback",
  studies: [
    {
      name: "EmptyState",
      title: "Empty state",
      question:
        "When nothing matches, should the empty state sit in a framed panel or stay plain on the page?",
      options: [
        {
          id: "centered-panel",
          label: "Centered, in a panel",
          props: { headingLevel: 2 },
        },
        {
          id: "plain-left-aligned",
          label: "Plain, left-aligned",
          props: { headingLevel: 3 },
        },
      ],
      props: {
        title: "No results found",
        detail: "Try a different search or clear the filters.",
        icon: "◎",
        actionLabel: "Clear filters",
      },
    },
    {
      name: "Spinner",
      title: "Spinner",
      question:
        "For a short wait, do you prefer a small ring or a larger one you can spot right away?",
      options: [
        {
          id: "small-quiet",
          label: "Small and quiet",
          props: { size: "sm", label: "Loading releases" },
        },
        {
          id: "large-prominent",
          label: "Large and easy to spot",
          props: { size: "lg", label: "Loading releases" },
        },
      ],
    },
    {
      name: "Progress",
      title: "Progress",
      question:
        "While a file uploads, should progress stay slim or take up more room?",
      options: [
        { id: "slim-header-row", label: "Slim, value in the header" },
        { id: "chunky-stacked", label: "Chunky, value stacked below" },
      ],
      props: {
        label: "Uploading photos",
        value: 64,
        max: 100,
        showValue: true,
      },
    },
    {
      name: "Skeleton",
      title: "Skeleton",
      question:
        "While results load, which placeholder reads better: text lines or a single block?",
      options: [
        {
          id: "text-lines",
          label: "Text lines",
          props: { shape: "text", count: 4, width: "100%" },
        },
        {
          id: "single-block",
          label: "One tall block",
          props: { shape: "block", count: 1, height: "10rem" },
        },
      ],
      props: { busy: true, label: "Loading results" },
    },
    {
      name: "Status",
      title: "Status",
      question:
        "For a simple status like Ready, does it work better as a pill or as plain text with a dot?",
      options: [
        { id: "pill", label: "Pill" },
        { id: "plain-dot-text", label: "Plain text with a dot" },
      ],
      props: { label: "Ready", tone: "success", pending: false },
    },
    {
      name: "Toaster",
      title: "Toaster",
      question:
        "After you save, should the confirmation appear at the top or the bottom, and how much room should it take?",
      options: [
        {
          id: "top-center-compact",
          label: "Top center, compact",
          props: { placement: "top-center" },
        },
        {
          id: "bottom-center-wide",
          label: "Bottom center, wider",
          props: { placement: "bottom-center" },
        },
      ],
      props: {
        label: "Notifications",
        title: "Saved",
        message: "Your changes are live.",
        tone: "success",
        duration: 0,
        maxVisible: 2,
        urgent: false,
        dismissible: true,
        actionLabel: "Undo",
      },
    },
  ],
};
