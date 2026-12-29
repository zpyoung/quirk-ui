import type { StudyGroup } from "./types";

export const overlays: StudyGroup = {
  name: "Layers",
  studies: [
    {
      name: "CommandPalette",
      title: "Command palette",
      question: "Should commands be grouped, or listed in one flat run?",
      options: [
        { id: "wide-grouped", label: "Wide, grouped by area" },
        {
          id: "narrow-flat",
          label: "Narrow, one flat list",
          props: {
            commands: [
              {
                id: "new-task",
                label: "New task",
                aliases: ["create", "todo"],
                shortcut: "Alt+1",
              },
              {
                id: "go-library",
                label: "Go to library",
                aliases: ["books"],
                shortcut: "Alt+2",
              },
              {
                id: "go-inbox",
                label: "Go to inbox",
                aliases: ["mail"],
                shortcut: "Alt+3",
              },
              {
                id: "toggle-theme",
                label: "Toggle theme",
                aliases: ["dark", "light"],
              },
              {
                id: "archive-done",
                label: "Archive completed",
                disabled: true,
                shortcut: "Alt+4",
              },
            ],
          },
        },
      ],
      props: { open: true, defaultOpen: true },
    },
    {
      name: "Dialog",
      title: "Dialog",
      question:
        "Centered over a dimmed page, or resting at the bottom with the page left alone?",
      options: [
        {
          id: "centered-modal",
          label: "Centered modal",
          props: { modal: true },
        },
        {
          id: "bottom-sheet",
          label: "Bottom sheet, no dimming",
          props: { modal: false, trapFocus: false, preventScroll: false },
        },
      ],
      props: { open: true, defaultOpen: true },
    },
    {
      name: "Drawer",
      title: "Drawer",
      question:
        "Should the panel slide in from the right edge, or rise from the bottom?",
      options: [
        {
          id: "right-edge-panel",
          label: "Right edge panel",
          props: { edge: "end" },
        },
        {
          id: "drawer-bottom-sheet",
          label: "Bottom sheet",
          props: { edge: "bottom" },
        },
      ],
      props: {
        open: true,
        defaultOpen: true,
        modal: true,
        trapFocus: true,
        preventScroll: true,
      },
    },
    {
      name: "Overlay",
      title: "Overlay",
      question:
        "Should the extra context stay in a narrow panel, or open wider under its trigger?",
      options: [
        {
          id: "narrow-below-start",
          label: "Narrow panel, tucked left",
          props: { placement: "bottom", align: "start" },
        },
        {
          id: "wide-below-center",
          label: "Wide panel, centered below",
          props: { placement: "bottom", align: "center" },
        },
      ],
      props: {
        open: true,
        defaultOpen: true,
        modal: false,
        offset: 10,
        children:
          "This panel holds the extra context for the selected item. It stays close to the trigger so you can read it without losing your place on the page.",
      },
    },
    {
      name: "Menu",
      title: "Menu",
      question: "Tight rows, or roomy rows with spaced separators?",
      options: [
        { id: "tight-compact", label: "Tight, compact rows" },
        { id: "roomy-spaced", label: "Roomy rows, spaced separators" },
      ],
      props: { open: true, defaultOpen: true, loopFocus: false },
    },
    {
      name: "Popover",
      title: "Popover",
      question: "Stacked field, or label and field on one row?",
      options: [
        { id: "stacked-field", label: "Stacked field" },
        { id: "inline-field", label: "Label beside field" },
      ],
      props: {
        open: true,
        defaultOpen: true,
        placement: "bottom-start",
        offset: 10,
        collisionPadding: 12,
        flip: false,
        modal: false,
        autoFocus: false,
      },
    },
    {
      name: "Tooltip",
      title: "Tooltip",
      question: "Should the hint sit above the button, or below it?",
      options: [
        {
          id: "above-trigger",
          label: "Above the button",
          props: { placement: "top" },
        },
        {
          id: "below-trigger",
          label: "Below the button",
          props: { placement: "bottom" },
        },
      ],
      props: {
        open: true,
        defaultOpen: true,
        openDelay: 0,
        closeDelay: 0,
        disabled: false,
        focusableWrapper: false,
        closeOnEscape: false,
        closeOnClick: false,
        closeOnPointerDown: false,
        closeOnScroll: false,
        interactive: false,
        offset: 10,
        collisionPadding: 12,
      },
    },
    {
      name: "Tour",
      title: "Tour",
      question:
        "Should the tour card point at the highlighted item, or sit centered on its own?",
      options: [
        {
          id: "anchored-below-target",
          label: "Anchored below the target",
          props: {
            steps: [
              {
                id: "search",
                target: "search",
                title: "Search anything",
                description: "Find pages and actions quickly from one place.",
                placement: "bottom",
              },
              {
                id: "settings",
                target: "settings",
                title: "Settings live here",
                description: "Adjust your preferences whenever you like.",
                placement: "bottom",
              },
            ],
          },
        },
        {
          id: "centered-card",
          label: "Centered card",
          props: {
            steps: [
              {
                id: "search",
                target: "search",
                title: "Search anything",
                description: "Find pages and actions quickly from one place.",
                placement: "center",
              },
              {
                id: "settings",
                target: "settings",
                title: "Settings live here",
                description: "Adjust your preferences whenever you like.",
                placement: "bottom",
              },
            ],
          },
        },
      ],
      props: {
        label: "Product tour",
        startLabel: "Start tour",
        targetTimeout: 10000,
        renderTargets: true,
        keyboardNavigation: false,
        closeOnEscape: false,
        closeOnInteractOutside: false,
        preventInteraction: false,
      },
    },
  ],
};
