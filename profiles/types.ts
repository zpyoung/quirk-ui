import type { Sample } from "../catalog";
import type { Style } from "../styles";

export type Field = string;
export type Value = string | number | boolean;
export type Choices = Record<Field, Value>;
export type Kind = "personal" | "app" | "user";

export type Screen = {
  name: string;
  html?: string;
  css?: string;
  image?: string;
  width: number;
  height: number;
};

export type Snapshot = { changes: Choices; answered: Field[]; locks: Field[] };
export type Revision = Snapshot & {
  label: string;
  at: number;
  decision?: { topic: string; choice: string; comment: string };
};
export type Profile = Snapshot & {
  id: string;
  name: string;
  kind: Kind;
  parentId: string | null;
  history: Revision[];
  screens: Screen[];
};
export type Space = { version: 1; activeId: string; profiles: Profile[] };
export type ProfileProps = {
  space: Space;
  update: (space: Space) => void;
  dark: boolean;
};
export type NewProfile = {
  name: string;
  kind: Kind;
  parentId: string | null;
  changes?: Choices;
  locks?: Field[];
  screens?: Screen[];
};

export type Mode =
  | "all"
  | "explore"
  | "unanswered"
  | "differences"
  | "specific"
  | "light"
  | "dark";
export type Question = {
  field: Field;
  title: string;
  question: string;
  sample: Sample;
  options: { value: Value; label: string }[];
};

export type Bundle = {
  format: "quirk-design/1";
  name: string;
  kind: Kind;
  style: Style;
  overrides: Choices;
  locks: Field[];
  screens: Screen[];
  tokens: {
    light: Record<string, string | number>;
    dark: Record<string, string | number>;
  };
  css: string;
  components: Record<string, unknown>;
  compositions: Record<string, unknown>;
  interactions: string[];
  instructions: string;
};
