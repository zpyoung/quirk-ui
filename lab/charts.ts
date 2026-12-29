import { study, type StudyGroup } from "./types";

export const charts: StudyGroup = {
  name: "Charts",
  studies: [
    study(
      "LineChart",
      "Straight segments with a dot at each point, or stepped segments with no dots?",
      {
        id: "line-straight-dots",
        label: "Straight, dotted",
        props: { stepped: false },
      },
      {
        id: "line-stepped-clean",
        label: "Stepped, plain",
        props: { stepped: true },
      },
    ),
    study(
      "BarChart",
      "Wide bars with square corners, or narrower bars with rounded tops?",
      {
        id: "bar-wide-square",
        label: "Wide, square corners",
        props: { includeZero: true },
      },
      {
        id: "bar-narrow-rounded",
        label: "Narrow, rounded tops",
        props: { includeZero: true },
      },
    ),
    study(
      "Sparkline",
      "A thick straight line, or a thin stepped one?",
      {
        id: "spark-straight-bold",
        label: "Straight and thick",
        props: { stepped: false },
      },
      {
        id: "spark-stepped-thin",
        label: "Stepped and thin",
        props: { stepped: true },
      },
    ),
    study(
      "BarList",
      "Largest first with value and share, or smallest first in slimmer rows?",
      {
        id: "barlist-descending-full",
        label: "Largest first, full numbers",
        props: { sort: "descending", showValue: true, showShare: true },
      },
      {
        id: "barlist-ascending-compact",
        label: "Smallest first, slim rows",
        props: { sort: "ascending", showValue: true, showShare: false },
      },
    ),
    study(
      "BarSegment",
      "A taller bar with the legend as a list, or a slim bar with the legend in chips?",
      {
        id: "barsegment-list-legend",
        label: "Tall bar, list legend",
        props: { showValue: true, showShare: true, showLegend: true },
      },
      {
        id: "barsegment-chip-legend",
        label: "Slim bar, chip legend",
        props: { showValue: true, showShare: false, showLegend: true },
      },
    ),
    study(
      "RadarChart",
      "Filled shapes inside fine rings, or outlines inside two bold rings?",
      {
        id: "radar-filled-fine-rings",
        label: "Filled, fine rings",
        props: { rings: 6 },
      },
      {
        id: "radar-outlined-bold-rings",
        label: "Outlines, bold rings",
        props: { rings: 2 },
      },
    ),
    study(
      "ScatterChart",
      "Large hollow markers on a full grid, or small filled markers on a light one?",
      {
        id: "scatter-hollow-large",
        label: "Large, hollow",
      },
      {
        id: "scatter-solid-small",
        label: "Small, filled",
      },
    ),
    study(
      "PieChart",
      "Slices edge to edge with the legend beside them, or gaps between slices with the legend below?",
      {
        id: "pie-touching-side-legend",
        label: "Touching, legend beside",
        props: { defaultSelectedKey: "apple" },
      },
      {
        id: "pie-separated-below-legend",
        label: "Separated, legend below",
        props: { defaultSelectedKey: "apple" },
      },
    ),
    study(
      "DonutChart",
      "A fat ring with a small centre, or a thin ring with room in the middle?",
      {
        id: "donut-fat-ring",
        label: "Fat ring",
        props: { innerRadius: 0.34 },
      },
      {
        id: "donut-thin-ring",
        label: "Thin ring",
        props: { innerRadius: 0.74 },
      },
    ),
  ],
};
