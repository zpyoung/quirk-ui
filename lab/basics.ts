import type { StudyGroup } from "./types";

export const basics: StudyGroup = {
  name: "Layout & text",
  studies: [
    {
      name: "Box",
      title: "Box",
      question:
        "A bordered panel, or a flat tinted block behind the same content?",
      props: { as: "div", padding: "lg", radius: "md" },
      items: [
        "Release notes",
        "Version 2.4 renames the billing export and fixes the duplicate invitation sent to new teammates.",
      ],
      options: [
        {
          id: "framed-surface",
          label: "Framed surface",
          props: { background: "surface", border: true },
        },
        {
          id: "flat-subtle",
          label: "Flat tinted block",
          props: { background: "subtle", border: false },
        },
      ],
    },
    {
      name: "Container",
      title: "Container",
      question: "Content flush to the edges, or held in with roomy gutters?",
      props: { as: "div", fluid: true, maxWidth: "full" },
      items: [
        "Weekly digest",
        "The design review moved to Tuesday, and the spring release notes are ready for your comments.",
      ],
      options: [
        {
          id: "edge-to-edge",
          label: "Edge to edge",
          props: { gutter: "none" },
        },
        {
          id: "roomy-gutters",
          label: "Roomy gutters",
          props: { gutter: "xl" },
        },
      ],
    },
    {
      name: "Flex",
      title: "Flex",
      question:
        "One row for a meeting summary, or stacked lines that scan top to bottom?",
      props: {
        as: "div",
        wrap: "wrap",
        align: "center",
        justify: "flex-start",
        gap: "sm",
      },
      items: ["Design review", "Tuesday 10:30", "Room 4B"],
      options: [
        {
          id: "side-by-side",
          label: "Side by side",
          props: { direction: "row" },
        },
        { id: "stacked", label: "Stacked", props: { direction: "column" } },
      ],
    },
    {
      name: "Grid",
      title: "Grid",
      question:
        "Two roomy columns, or three tighter columns that fit more at a glance?",
      props: { as: "div", gap: "sm" },
      items: [
        "Draft",
        "In review",
        "Approved",
        "Scheduled",
        "Published",
        "Archived",
      ],
      options: [
        {
          id: "fixed-two-columns",
          label: "Fixed two columns",
          props: { columns: 2 },
        },
        {
          id: "fixed-three-columns",
          label: "Fixed three columns",
          props: { columns: 3 },
        },
      ],
    },
    {
      name: "Text",
      title: "Text",
      question: "Trim the note to two lines, or show it in full?",
      props: {
        as: "p",
        children:
          "The spring release notes are ready for your review. We renamed the billing export, fixed the duplicate invitation bug, and made the dashboard load noticeably faster on older phones.",
        tone: "default",
        size: "md",
        weight: "normal",
        leading: "normal",
        align: "start",
      },
      options: [
        {
          id: "clamped-two-lines",
          label: "Clamped to two lines",
          props: { clamp: 2 },
        },
        { id: "full-text", label: "Full text shown", props: { clamp: 0 } },
      ],
    },
    {
      name: "Separator",
      title: "Separator",
      question:
        "A rule between stacked sections, or a vertical divider within a row?",
      props: { decorative: false },
      options: [
        {
          id: "horizontal-rule",
          label: "Horizontal rule",
          props: { orientation: "horizontal" },
        },
        {
          id: "vertical-divider",
          label: "Vertical divider",
          props: { orientation: "vertical" },
        },
      ],
    },
    {
      name: "Link",
      title: "Link",
      question:
        "A plain underline for this external link, or a tinted label with an external marker?",
      props: {
        href: "https://example.com/quirk-guide",
        target: "_blank",
        external: true,
        children: "Read the Quirk UI guide",
        icon: "",
      },
      options: [
        { id: "plain-underline", label: "Plain underline" },
        { id: "tinted-external", label: "Tinted, with external marker" },
      ],
    },
    {
      name: "IconButton",
      title: "IconButton",
      question:
        "A filled button for the close action, or a quiet outlined one?",
      props: { label: "Close dialog", close: true, type: "button" },
      options: [
        {
          id: "filled-primary",
          label: "Filled",
          props: { variant: "primary" },
        },
        {
          id: "outlined-secondary",
          label: "Outlined",
          props: { variant: "secondary" },
        },
      ],
    },
    {
      name: "Toggle",
      title: "Toggle",
      question: "Both toggles are on: an accent outline, or a solid fill?",
      props: {
        children: "Focus mode",
        indicator: "●",
        disabled: false,
        pressed: true,
      },
      options: [
        { id: "pressed-outline", label: "Pressed, outlined" },
        { id: "pressed-filled", label: "Pressed, filled" },
      ],
    },
  ],
};
