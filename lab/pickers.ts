import type { StudyGroup } from "./types";

const fruitOptions = [
  { value: "apple", label: "Apple", group: "Fruit" },
  { value: "apricot", label: "Apricot", group: "Fruit" },
  { value: "carrot", label: "Carrot", group: "Vegetable" },
  { value: "cucumber", label: "Cucumber", group: "Vegetable", disabled: true },
];

export const pickers: StudyGroup = {
  name: "Pickers & editor",
  studies: [
    {
      name: "Combobox",
      title: "Combobox",
      question:
        "Should the suggestions sit in a roomy grouped list, or a tighter flat one?",
      props: {
        label: "Fruit",
        name: "fruit",
        placeholder: "Search fruit",
        defaultOpen: true,
        options: fruitOptions,
      },
      options: [
        {
          id: "grouped-roomy",
          label: "Grouped, roomy list",
          props: { defaultValue: "apple", clearable: true },
        },
        {
          id: "dense-flat",
          label: "Dense flat list",
          props: { defaultValue: "apple", clearable: false },
        },
      ],
    },
    {
      name: "Select",
      title: "Select",
      question: "Which open list is easier to scan, tall rows or tight rows?",
      props: {
        label: "Fruit",
        name: "fruit",
        placeholder: "Choose fruit",
        defaultOpen: true,
        options: fruitOptions,
      },
      options: [
        {
          id: "roomy-single-pick",
          label: "Roomy single pick",
          props: {
            defaultValue: "apple",
            multiple: false,
            closeOnSelect: true,
            clearable: true,
          },
        },
        {
          id: "compact-single-pick",
          label: "Compact single pick",
          props: {
            defaultValue: "apple",
            multiple: false,
            closeOnSelect: true,
            clearable: false,
          },
        },
      ],
    },
    {
      name: "DatePicker",
      title: "Date picker",
      question:
        "Both popups pick the same February range. Should the days be round discs in a soft popup, or square tiles joined by a band?",
      props: {
        label: "Date",
        name: "date",
        min: "2028-01-01",
        max: "2028-12-31",
        locale: "en-US",
        timeZone: "UTC",
        selectionMode: "range",
        defaultValue: ["2028-02-14", "2028-02-21"],
        defaultFocusedValue: "2028-02-14",
        defaultOpen: true,
      },
      options: [
        {
          id: "round-soft-range-popup",
          label: "Round days, soft popup",
          props: {
            selectionMode: "range",
            defaultValue: ["2028-02-14", "2028-02-21"],
            defaultFocusedValue: "2028-02-14",
          },
        },
        {
          id: "square-banded-range-popup",
          label: "Square days, continuous band",
          props: {
            selectionMode: "range",
            defaultValue: ["2028-02-14", "2028-02-21"],
            defaultFocusedValue: "2028-02-14",
          },
        },
      ],
    },
    {
      name: "Calendar",
      title: "Calendar",
      question:
        "Both calendars show the same February range. Should it sit plain with round days, or framed with square banded days?",
      props: {
        label: "Choose date",
        name: "calendar-date",
        min: "2028-01-01",
        max: "2028-12-31",
        locale: "en-US",
        timeZone: "UTC",
        selectionMode: "range",
        defaultValue: ["2028-02-14", "2028-02-21"],
        defaultFocusedValue: "2028-02-14",
        hint: "Pick a start and end.",
      },
      options: [
        {
          id: "plain-round-calendar",
          label: "Plain, round days",
          props: {
            selectionMode: "range",
            defaultValue: ["2028-02-14", "2028-02-21"],
            defaultFocusedValue: "2028-02-14",
          },
        },
        {
          id: "framed-square-calendar",
          label: "Framed, square banded days",
          props: {
            selectionMode: "range",
            defaultValue: ["2028-02-14", "2028-02-21"],
            defaultFocusedValue: "2028-02-14",
          },
        },
      ],
    },
    {
      name: "RichTextEditor",
      title: "Rich text editor",
      question:
        "Which writing surface is easier to read, roomy with soft edges or compact and boxed?",
      props: {
        label: "Body",
        name: "body",
        hint: "Use headings, emphasis and links.",
        placeholder: "Start writing…",
        defaultValue: {
          type: "doc",
          content: [
            {
              type: "heading",
              attrs: { level: 2 },
              content: [{ type: "text", text: "Saturday market notes" }],
            },
            {
              type: "paragraph",
              content: [
                { type: "text", text: "We came home with " },
                {
                  type: "text",
                  text: "apples, apricots and cucumbers",
                  marks: [{ type: "strong" }],
                },
                { type: "text", text: " for the week." },
              ],
            },
            {
              type: "bullet_list",
              content: [
                {
                  type: "list_item",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        { type: "text", text: "Save the receipt in the " },
                        {
                          type: "text",
                          text: "receipts folder",
                          marks: [
                            {
                              type: "link",
                              attrs: {
                                href: "https://example.com/receipts",
                                title: null,
                              },
                            },
                          ],
                        },
                        { type: "text", text: " before Friday." },
                      ],
                    },
                  ],
                },
                {
                  type: "list_item",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        {
                          type: "text",
                          text: "Plan two dinners around the vegetables.",
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
      options: [
        {
          id: "roomy-writing-surface",
          label: "Roomy writing surface",
          props: { required: true },
        },
        {
          id: "compact-boxed-editor",
          label: "Compact boxed editor",
          props: { required: false },
        },
      ],
    },
  ],
};
