import type { StudyGroup } from "./types";

export const inputs: StudyGroup = {
  name: "Form elements",
  studies: [
    {
      name: "Field",
      title: "Field",
      question: "Where should the field label sit?",
      props: {
        label: "Project name",
        name: "project-name",
        placeholder: "Launch brief",
        hint: "Shown on the project header.",
      },
      options: [
        {
          id: "inside-label-filled-box",
          label: "Label inside a filled box",
          props: {
            labelPosition: "inside",
            defaultValue: "Q2 launch brief",
          },
        },
        {
          id: "above-label-outlined-box",
          label: "Label above an outlined box",
          props: {
            labelPosition: "above",
            defaultValue: "Q2 launch brief",
          },
        },
      ],
    },
    {
      name: "Textarea",
      title: "Textarea",
      question: "Which notes box feels better to write in?",
      props: {
        label: "Release notes",
        name: "release-notes",
        placeholder: "What changed for customers?",
        hint: "Plain text. Line breaks are kept.",
      },
      options: [
        {
          id: "fixed-three-rows",
          label: "Fixed three-row box",
          props: {
            rows: 3,
            resize: "none",
            defaultValue:
              "Added dark mode.\nFixed checkout totals.\nSearch is faster.",
          },
        },
        {
          id: "tall-ruled-auto-grow",
          label: "Taller ruled box that grows",
          props: {
            rows: 5,
            resize: "vertical",
            autoGrow: true,
            maxRows: 6,
            defaultValue:
              "Added dark mode.\nFixed checkout totals.\nSearch is faster.",
          },
        },
      ],
    },
    {
      name: "Checkbox",
      title: "Checkbox",
      question: "Which checkbox row do you prefer?",
      props: {
        label: "Email me the weekly digest",
        name: "weekly-digest",
        hint: "One email on Fridays. Unsubscribe anytime.",
      },
      options: [
        {
          id: "square-check",
          label: "Checked square box",
          props: { defaultChecked: true, value: "yes" },
        },
        {
          id: "round-check-in-card",
          label: "Round check in a card row",
          props: { defaultChecked: true, value: "yes" },
        },
      ],
    },
    {
      name: "RadioGroup",
      title: "Radio group",
      question: "How should the delivery speeds be laid out?",
      props: {
        label: "Delivery speed",
        name: "delivery-speed",
        hint: "Choose one speed for this order.",
        defaultValue: "standard",
        options: [
          {
            value: "standard",
            label: "Standard",
            description: "3 to 5 business days",
          },
          {
            value: "express",
            label: "Express",
            description: "1 to 2 business days",
          },
          {
            value: "same-day",
            label: "Same day",
            description: "Order by 2 pm",
          },
        ],
      },
      options: [
        {
          id: "vertical-list-with-notes",
          label: "Vertical list with notes",
          props: { orientation: "vertical" },
        },
        {
          id: "inline-pills",
          label: "Inline pills",
          props: { orientation: "inline" },
        },
      ],
    },
    {
      name: "NumberInput",
      title: "Number input",
      question: "Should the guest count show stepper buttons?",
      props: {
        label: "Guests",
        name: "guests",
        hint: "Up to 20 guests per booking.",
        min: 0,
        max: 20,
        step: 1,
        locale: "en-US",
      },
      options: [
        {
          id: "steppers-beside-value",
          label: "Steppers beside the value",
          props: { steppers: true, defaultValue: 4 },
        },
        {
          id: "plain-centered-field",
          label: "Plain centered field",
          props: { steppers: false, defaultValue: 4 },
        },
      ],
    },
    {
      name: "Slider",
      title: "Slider",
      question: "Which slider shape is easier to read?",
      props: {
        label: "Corner radius",
        name: "radius",
        min: 0,
        max: 24,
        step: 1,
        valueSuffix: "px",
        showValue: true,
      },
      options: [
        {
          id: "chunky-slider",
          label: "Chunky track, filled thumb",
          props: { defaultValue: 12, thumbAlignment: "contain" },
        },
        {
          id: "slim-slider",
          label: "Slim track, hollow thumb",
          props: { defaultValue: 12, thumbAlignment: "center" },
        },
      ],
    },
    {
      name: "RangeSlider",
      title: "Range slider",
      question: "Which price range slider feels clearer?",
      props: {
        label: "Price range",
        thumbLabels: ["Minimum price", "Maximum price"],
        names: ["min-price", "max-price"],
        min: 0,
        max: 250,
        step: 10,
        showValue: true,
      },
      options: [
        {
          id: "broad-band-slider",
          label: "Thick track, solid thumbs",
          props: { defaultValue: [50, 180], thumbAlignment: "contain" },
        },
        {
          id: "slim-band-slider",
          label: "Thin band, hollow thumbs",
          props: { defaultValue: [50, 180], thumbAlignment: "center" },
        },
      ],
    },
    {
      name: "TagsInput",
      title: "Tags input",
      question: "Which tag style do you prefer?",
      props: {
        label: "Project tags",
        name: "project-tags",
        placeholder: "Add a tag",
        hint: "Press Enter or comma to add a tag.",
        defaultValue: ["Design", "React", "Launch"],
      },
      options: [
        {
          id: "pill-tags-filled-box",
          label: "Pill tags in a filled box",
        },
        {
          id: "square-tags-outlined-box",
          label: "Square tags in an outlined box",
        },
      ],
    },
    {
      name: "FileUpload",
      title: "File upload",
      question: "How prominent should the upload area be?",
      props: {
        label: "Upload assets",
        name: "assets",
        hint: "Images or PDF, up to 2 MB each.",
        accept: "image/*,.pdf",
        multiple: true,
        maxFiles: 4,
        maxSize: 2097152,
        buttonLabel: "Choose files",
        dropLabel: "Drag files here to upload",
      },
      options: [
        {
          id: "compact-drop-zone",
          label: "Compact drop zone",
        },
        {
          id: "tall-drop-zone",
          label: "Tall drop zone",
        },
      ],
    },
  ],
};
