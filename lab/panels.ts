import type { StudyGroup } from "./types";

export const panels: StudyGroup = {
  name: "Panels",
  studies: [
    {
      name: "Splitter",
      title: "Splitter",
      question:
        "Should the inspector sit beside the preview, or stack above it?",
      options: [
        {
          id: "side-by-side",
          label: "Side by side",
          props: { orientation: "horizontal", defaultSize: [35, 65] },
        },
        {
          id: "stacked",
          label: "Stacked",
          props: { orientation: "vertical", defaultSize: [35, 65] },
        },
      ],
      props: {
        keyboardResizeBy: 5,
        panels: [
          {
            id: "inspector",
            label: "Inspector",
            content: "Opacity 72%. Blend mode: Multiply. Ratio locked.",
            minSize: 15,
            maxSize: 70,
            collapsible: true,
            collapsedSize: 0,
          },
          {
            id: "preview",
            label: "Preview",
            content: "Spring sale banner, draft 3: 20% off through Sunday.",
            minSize: 15,
          },
        ],
      },
    },
    {
      name: "Carousel",
      title: "Carousel",
      question: "Show one featured story at a time, or two side by side?",
      options: [
        {
          id: "one-at-a-time",
          label: "One at a time",
          props: { slidesPerPage: 1, defaultPage: 0 },
        },
        {
          id: "two-up",
          label: "Two side by side",
          props: { slidesPerPage: 2, defaultPage: 0 },
        },
      ],
      props: {
        label: "Featured stories",
        loop: true,
        slides: [
          {
            title: "Spring collection",
            text: "New linen shirts and lightweight jackets, in stores now.",
            actionLabel: "Shop spring",
          },
          {
            title: "Studio visit",
            text: "Inside the Lisbon workshop where our chairs are made.",
            actionLabel: "Meet the makers",
          },
          {
            title: "Weekend hours",
            text: "All stores open until 8pm on Saturday and Sunday.",
            actionLabel: "Store hours",
          },
          {
            title: "Care guide",
            text: "How to wash and re-wax a canvas tote so it lasts.",
            actionLabel: "Care tips",
          },
        ],
      },
    },
    {
      name: "Tabs",
      title: "Tabs",
      question:
        "Which selected tab reads better, a raised segment or a filled pill?",
      options: [
        {
          id: "segmented-track",
          label: "Segmented track",
          props: { appearance: "segment" },
        },
        {
          id: "accent-pills",
          label: "Accent pills",
          props: { appearance: "pill" },
        },
      ],
      props: {
        label: "Project views",
        value: "activity",
        orientation: "horizontal",
        activationMode: "automatic",
        lazy: false,
        items: [
          {
            value: "overview",
            label: "Overview",
            content:
              "Twelve tasks are due this week. Three are blocked on the client review.",
          },
          {
            value: "activity",
            label: "Activity",
            content: "Maya commented on the homepage mockup 12 minutes ago.",
          },
          {
            value: "settings",
            label: "Settings",
            content:
              "Notifications go to the whole team. Only owners can change billing.",
          },
          {
            value: "archive",
            label: "Archive",
            content: "Finished projects from 2024 and earlier live here.",
            disabled: true,
          },
        ],
      },
    },
    {
      name: "Accordion",
      title: "Accordion",
      question:
        "Should sections share one divided box, or sit as separate cards?",
      options: [
        {
          id: "divided-list",
          label: "Divided list",
        },
        {
          id: "separate-cards",
          label: "Separate cards",
        },
      ],
      props: {
        multiple: true,
        collapsible: true,
        defaultValue: ["shipping", "returns"],
        items: [
          {
            value: "shipping",
            title: "Shipping",
            content:
              "Orders ship within two business days, tracked in your account.",
          },
          {
            value: "returns",
            title: "Returns",
            content:
              "Returns are accepted within 30 days. Start one from your orders page.",
          },
        ],
      },
    },
    {
      name: "Collapsible",
      title: "Collapsible",
      question:
        "Should the open details sit in a tinted box, or read as plain text?",
      options: [
        {
          id: "tinted-box",
          label: "Tinted box",
          props: { defaultOpen: true },
        },
        {
          id: "plain-panel",
          label: "Plain panel",
          props: { defaultOpen: true },
        },
      ],
      props: {
        label: "Delivery details",
        children:
          "Orders ship within two business days, tracked by email. You can change the address until the parcel leaves the depot.",
        disabled: false,
      },
    },
  ],
};
