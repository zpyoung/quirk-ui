import type { StudyGroup } from "./types";

export const compositions: StudyGroup = {
  name: "Compositions",
  studies: [
    {
      name: "project-planning",
      title: "Project planning",
      question: "Should the task table lead, or should progress lead?",
      options: [
        { id: "table-first", label: "Table first, progress underneath" },
        { id: "progress-first", label: "Progress first, table underneath" },
      ],
      parts: [
        {
          slot: "metric",
          component: "Metric",
          props: { label: "Tasks finished", value: "18 of 24", change: 12 },
        },
        {
          slot: "progress",
          component: "Progress",
          props: {
            label: "Sprint progress",
            value: 18,
            max: 24,
            showValue: true,
          },
        },
        {
          slot: "tasks",
          component: "Table",
          props: {
            caption: "Tasks due this week",
            columns: [
              { key: "task", label: "Task" },
              { key: "owner", label: "Owner" },
              { key: "state", label: "State" },
            ],
            rows: [
              { task: "Review launch copy", owner: "Maya", state: "In review" },
              { task: "Fix checkout bug", owner: "Sam", state: "Today" },
              { task: "Book user calls", owner: "Priya", state: "Thursday" },
            ],
          },
        },
        {
          slot: "milestones",
          component: "Timeline",
          props: {
            items: [
              {
                id: "draft",
                heading: "Draft plan shared",
                timeLabel: "Mon",
                status: { label: "Done", tone: "success" },
              },
              {
                id: "review",
                heading: "Team review",
                timeLabel: "Thu 10:00",
                status: { label: "Booked", tone: "info" },
              },
            ],
          },
        },
      ],
    },
    {
      name: "inbox-triage",
      title: "Inbox triage",
      question:
        "Should the unread count sit in a top bar, or anchor a side summary?",
      options: [
        { id: "header-bar-list", label: "Top bar, then the messages" },
        { id: "side-summary", label: "Side summary, messages beside it" },
      ],
      parts: [
        {
          slot: "meta",
          component: "Status",
          props: { label: "3 unread", tone: "warning" },
        },
        {
          slot: "first",
          component: "InboxRow",
          props: {
            sender: "Maya Chen",
            subject: "Pricing page is ready for review",
            time: "9:42",
            unread: true,
          },
        },
        {
          slot: "second",
          component: "InboxRow",
          props: {
            sender: "Sam Ortiz",
            subject: "Invoice for March is attached",
            time: "8:15",
            unread: true,
          },
        },
        {
          slot: "third",
          component: "InboxRow",
          props: {
            sender: "Priya Nair",
            subject: "Can we move Thursday's call?",
            time: "Yesterday",
            unread: false,
          },
        },
        {
          slot: "action",
          component: "Button",
          props: {
            children: "Mark all read",
            variant: "primary",
            type: "button",
          },
        },
      ],
    },
    {
      name: "sign-up",
      title: "Sign up",
      question:
        "Should the plan choice come after the fields, or be grouped to one side?",
      options: [
        { id: "form-first", label: "One column, plan near the end" },
        { id: "plan-first", label: "Plan grouped at the side" },
      ],
      parts: [
        {
          slot: "name",
          component: "TextField",
          props: {
            label: "Full name",
            name: "fullName",
            type: "text",
            placeholder: "Jordan Lee",
            labelPosition: "above",
          },
        },
        {
          slot: "email",
          component: "TextField",
          props: {
            label: "Email",
            name: "email",
            type: "email",
            placeholder: "you@example.com",
            required: true,
            labelPosition: "above",
          },
        },
        {
          slot: "plan",
          component: "SegmentedControl",
          props: {
            label: "Plan",
            name: "plan",
            defaultValue: "free",
            options: [
              { value: "free", label: "Free" },
              { value: "pro", label: "Pro" },
            ],
          },
        },
        {
          slot: "updates",
          component: "Switch",
          props: {
            label: "Email me product news",
            name: "updates",
            defaultChecked: true,
          },
        },
        {
          slot: "submit",
          component: "Button",
          props: {
            children: "Create account",
            variant: "primary",
            type: "button",
          },
        },
      ],
    },
    {
      name: "analytics-report",
      title: "Analytics report",
      question:
        "Should the trend chart lead, or the headline number and sources?",
      options: [
        { id: "chart-first", label: "Chart first, numbers underneath" },
        { id: "headline-first", label: "Headline first, chart underneath" },
      ],
      parts: [
        {
          slot: "headline",
          component: "Metric",
          props: { label: "Weekly visits", value: "12,480", change: 4.2 },
        },
        {
          slot: "trend",
          component: "AreaChart",
          props: {
            label: "Daily visits this week",
            data: [
              { label: "Mon", value: 310 },
              { label: "Tue", value: 420 },
              { label: "Wed", value: 380 },
              { label: "Thu", value: 510 },
              { label: "Fri", value: 470 },
              { label: "Sat", value: 640 },
            ],
          },
        },
        {
          slot: "sources",
          component: "BarList",
          props: {
            label: "Traffic sources",
            unit: "visits",
            sort: "descending",
            showValue: true,
            showShare: true,
            data: [
              { label: "Search", value: 420 },
              { label: "Direct", value: 310 },
              { label: "Social", value: 180 },
            ],
          },
        },
        {
          slot: "note",
          component: "Alert",
          props: {
            children: "Saturday was the busiest day this week.",
            tone: "info",
          },
        },
      ],
    },
    {
      name: "delivery-status",
      title: "Delivery status",
      question: "Should the tracking timeline lead, or the current status?",
      options: [
        { id: "lane-first", label: "Timeline first, status at the side" },
        { id: "status-first", label: "Status first, timeline underneath" },
      ],
      parts: [
        {
          slot: "status",
          component: "Status",
          props: { label: "Out for delivery", tone: "info" },
        },
        {
          slot: "progress",
          component: "Progress",
          props: {
            label: "Delivery progress",
            value: 3,
            max: 4,
            showValue: true,
          },
        },
        {
          slot: "events",
          component: "Timeline",
          props: {
            items: [
              {
                id: "packed",
                heading: "Packed",
                timeLabel: "9:12 am",
                status: { label: "Done", tone: "success" },
              },
              {
                id: "depot",
                heading: "Left the depot",
                timeLabel: "10:04 am",
                status: { label: "Done", tone: "success" },
              },
              {
                id: "van",
                heading: "Out for delivery",
                body: "Arriving between 2 and 4 pm",
                timeLabel: "Today",
                status: { label: "Now", tone: "info" },
              },
            ],
          },
        },
        {
          slot: "address",
          component: "Box",
          props: {
            children: "Delivery address: 12 King Street",
            as: "div",
            padding: "sm",
            background: "surface",
            border: true,
            radius: "md",
          },
        },
        {
          slot: "help",
          component: "Link",
          props: { children: "Get delivery help", href: "#delivery-help" },
        },
      ],
    },
    {
      name: "search-filters",
      title: "Search filters",
      question: "Should filters form a side rail, or sit below a results bar?",
      options: [
        { id: "sidebar-filters", label: "Filters in a side rail" },
        { id: "results-bar", label: "Results bar, filters underneath" },
      ],
      parts: [
        {
          slot: "query",
          component: "TextField",
          props: {
            label: "Search",
            name: "query",
            type: "search",
            defaultValue: "Trail shoes",
            placeholder: "Search products",
            labelPosition: "above",
          },
        },
        {
          slot: "category",
          component: "RadioGroup",
          props: {
            label: "Category",
            name: "category",
            defaultValue: "shoes",
            orientation: "vertical",
            options: [
              { value: "shoes", label: "Shoes" },
              { value: "clothing", label: "Clothing" },
              { value: "gear", label: "Gear" },
            ],
          },
        },
        {
          slot: "price",
          component: "RangeSlider",
          props: {
            label: "Price range",
            name: "price",
            names: ["minPrice", "maxPrice"],
            thumbLabels: ["Minimum price", "Maximum price"],
            defaultValue: [20, 120],
            min: 0,
            max: 200,
            step: 10,
            showValue: true,
          },
        },
        {
          slot: "stock",
          component: "Switch",
          props: {
            label: "In stock only",
            name: "inStock",
            defaultChecked: true,
          },
        },
        {
          slot: "count",
          component: "Badge",
          props: { children: "48 results", tone: "neutral" },
        },
        {
          slot: "apply",
          component: "Button",
          props: {
            children: "Show results",
            variant: "primary",
            type: "button",
          },
        },
        {
          slot: "pages",
          component: "Pagination",
          props: {
            label: "Search pages",
            defaultPage: 1,
            pageSize: 12,
            totalItems: 48,
            siblingCount: 1,
            boundaryCount: 1,
            hrefTemplate: "#results-{page}",
          },
        },
      ],
    },
    {
      name: "document-review",
      title: "Document review",
      question:
        "Should the document lead, or the reviewer and review progress?",
      options: [
        { id: "document-first", label: "Document first, reviewer underneath" },
        { id: "reviewer-first", label: "Reviewer first, document beside it" },
      ],
      parts: [
        {
          slot: "title",
          component: "Heading",
          props: { level: 2, children: "Launch brief v3" },
        },
        {
          slot: "reviewer",
          component: "InboxRow",
          props: {
            sender: "Priya Nair",
            subject: "Left 3 comments on the launch brief",
            time: "10:20",
            unread: true,
          },
        },
        {
          slot: "comment",
          component: "Alert",
          props: {
            children: "Priya asked for a shorter intro and clearer dates.",
            tone: "warning",
          },
        },
        {
          slot: "status",
          component: "Status",
          props: { label: "Changes requested", tone: "warning" },
        },
        {
          slot: "progress",
          component: "Progress",
          props: {
            label: "Review progress",
            value: 2,
            max: 3,
            showValue: true,
          },
        },
        {
          slot: "approve",
          component: "Button",
          props: {
            children: "Approve document",
            variant: "primary",
            type: "button",
          },
        },
        {
          slot: "request",
          component: "Button",
          props: {
            children: "Request changes",
            variant: "secondary",
            type: "button",
          },
        },
      ],
    },
    {
      name: "release-dashboard",
      title: "Release dashboard",
      question: "Should the plan split lead, or the headline metrics?",
      options: [
        { id: "metrics-first", label: "Metrics first, plan split underneath" },
        { id: "donut-first", label: "Plan split first, metrics beside it" },
      ],
      parts: [
        {
          slot: "users",
          component: "Metric",
          props: { label: "Active users", value: "12,480", change: 4.2 },
        },
        {
          slot: "errors",
          component: "Metric",
          props: { label: "Errors today", value: "18", change: -12 },
        },
        {
          slot: "trend",
          component: "Sparkline",
          props: {
            label: "Active users today",
            data: [
              { label: "9am", value: 210 },
              { label: "10am", value: 340 },
              { label: "11am", value: 310 },
              { label: "12pm", value: 460 },
              { label: "1pm", value: 520 },
              { label: "2pm", value: 610 },
            ],
          },
        },
        {
          slot: "plans",
          component: "DonutChart",
          props: {
            label: "Sign-ups by plan",
            summary: "Plans",
            innerRadius: 0.6,
            data: [
              { key: "free", label: "Free", value: 64 },
              { key: "pro", label: "Pro", value: 28 },
              { key: "team", label: "Team", value: 8 },
            ],
          },
        },
        {
          slot: "checks",
          component: "Progress",
          props: {
            label: "Release checks",
            value: 9,
            max: 10,
            showValue: true,
          },
        },
        {
          slot: "status",
          component: "Status",
          props: { label: "Ready to ship", tone: "success" },
        },
      ],
    },
  ],
};
