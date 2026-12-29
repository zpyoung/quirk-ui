import { basics } from "./basics";
import { inputs } from "./inputs";
import { pickers } from "./pickers";
import { navigation } from "./navigation";
import { panels } from "./panels";
import { overlays } from "./overlays";
import { feedback } from "./feedback";
import { charts } from "./charts";
import { compositions } from "./compositions";
import { pages } from "../compositions/catalog";
import type { Study, StudyGroup } from "./types";

export const studyGroups: StudyGroup[] = [
  basics,
  inputs,
  pickers,
  navigation,
  panels,
  overlays,
  feedback,
  charts,
  compositions,
  { name: "Pages & apps", studies: pages },
];

export const studies: Study[] = studyGroups.flatMap((group) => group.studies);

export type StudyId = `component:${string}` | `composition:${string}`;

export function studyId(s: Study): StudyId {
  if (s.parts) {
    if (s.parts.length) return `composition:${s.name}` as StudyId;
  }
  if (/^[a-z]/.test(s.name)) return `composition:${s.name}` as StudyId;
  return `component:${s.name}` as StudyId;
}

export const studyById = new Map(studies.map((s) => [studyId(s), s] as const));

export function isStudyId(s: string): s is StudyId {
  return studyById.has(s as StudyId);
}

export const studyIds: StudyId[] = studies.map((s) => studyId(s));
