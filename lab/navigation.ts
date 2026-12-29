import type { StudyGroup } from "./types";

export const navigation: StudyGroup = {
  name: "Wayfinding",
  studies: [
    {
      name: "Breadcrumb",
      title: "Breadcrumb",
      question: "A tight chevron trail, or roomier pills that show every step?",
      props: {
        label: "Breadcrumb",
        items: [
          { id: "home", label: "Home", href: "#home" },
          { id: "catalog", label: "Catalog", href: "#catalog" },
          { id: "clothing", label: "Clothing", href: "#clothing" },
          { id: "shoes", label: "Shoes", href: "#shoes" },
          {
            id: "running",
            label: "Running shoes",
            href: "#running-shoes",
            current: true,
          },
        ],
      },
      options: [
        {
          id: "compact-chevrons",
          label: "Compact, collapsed trail",
          props: { maxItems: 4 },
        },
        {
          id: "stepped-pills",
          label: "Roomier pills, every step",
          props: { maxItems: 5 },
        },
      ],
    },
    {
      name: "Navbar",
      title: "Navbar",
      question: "Underline the current section, or fill it like a pill?",
      props: {
        label: "Primary",
        brand: { label: "Quirk", href: "#home", icon: "◆" },
        links: [
          { value: "home", label: "Home", href: "#home", icon: "⌂" },
          { value: "docs", label: "Docs", href: "#docs", current: true },
          { value: "pricing", label: "Pricing", href: "#pricing" },
          { value: "about", label: "About", href: "#about", overflow: true },
        ],
        defaultValue: "docs",
        action: { label: "Sign in", href: "#signin" },
      },
      options: [
        {
          id: "underline-current",
          label: "Compact tabs, underlined current",
        },
        {
          id: "pill-current",
          label: "Roomier pills, filled current",
          props: {
            links: [
              { value: "home", label: "Home", href: "#home", icon: "⌂" },
              { value: "docs", label: "Docs", href: "#docs", current: true },
              { value: "pricing", label: "Pricing", href: "#pricing" },
              { value: "about", label: "About", href: "#about" },
            ],
          },
        },
      ],
    },
    {
      name: "Pagination",
      title: "Pagination",
      question: "Small arrow squares, or larger labelled pages you can tap?",
      props: {
        label: "Pagination",
        defaultPage: 5,
        page: 5,
        pageSize: 10,
        totalItems: 235,
        siblingCount: 1,
        boundaryCount: 1,
        hrefTemplate: "#results-{page}",
      },
      options: [
        {
          id: "compact-arrow-pages",
          label: "Compact arrows and numbers",
        },
        {
          id: "spacious-labelled-pages",
          label: "Spacious labels, wider window",
          props: { siblingCount: 2, boundaryCount: 2 },
        },
      ],
    },
    {
      name: "Timeline",
      title: "Timeline",
      question: "A plain line of events, or each event in its own card?",
      props: {
        items: [
          {
            id: "created",
            heading: "Order created",
            body: "Maya Chen placed the order for the spring release kit.",
            timestamp: "2026-12-28T09:42:00.000Z",
            status: { label: "Completed", tone: "success" },
          },
          {
            id: "address",
            heading: "Address confirmed",
            body: "Delivery address verified against the billing profile.",
            timestamp: "2026-12-28T10:05:00.000Z",
            status: "Confirmed",
            tone: "info",
          },
          {
            id: "carrier",
            heading: "Handed to carrier",
            body: "Parcel collected from the fulfilment centre.",
            timestamp: "2026-12-28T11:20:00.000Z",
            status: { label: "In transit", tone: "info", live: true },
            action: {
              id: "track",
              label: "Track shipment",
              href: "#track-shipment",
            },
          },
        ],
      },
      options: [
        {
          id: "compact-line",
          label: "Compact line, small markers",
        },
        {
          id: "carded-events",
          label: "Roomier cards, dashed connector",
          props: { reverse: false },
        },
      ],
    },
    {
      name: "TreeView",
      title: "Tree view",
      question: "Tight rows with a single pick, or guided rows with several?",
      props: {
        label: "Files",
        selectionMode: "single",
        defaultExpandedValue: ["documents", "reports"],
        defaultSelectedValue: ["q1"],
        nodes: [
          {
            id: "documents",
            label: "Documents",
            children: [
              {
                id: "reports",
                label: "Reports",
                children: [
                  { id: "q1", label: "Quarter one report" },
                  { id: "archive", label: "Archive", disabled: true },
                ],
              },
              { id: "budget", label: "Budget 2026" },
            ],
          },
          {
            id: "photos",
            label: "Photos",
            children: [{ id: "launch", label: "Launch day" }],
          },
          { id: "readme", label: "Read me" },
        ],
      },
      options: [
        {
          id: "compact-flat-tree",
          label: "Compact rows, one selection",
        },
        {
          id: "roomy-guided-tree",
          label: "Roomy guided rows, multiple picks",
          props: {
            selectionMode: "multiple",
            defaultSelectedValue: ["q1", "budget"],
          },
        },
      ],
    },
  ],
};
