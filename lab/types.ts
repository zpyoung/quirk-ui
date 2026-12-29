export type Props = { [key: string]: unknown };

export type Look = {
  id: string;
  label: string;
  props?: Props;
};

export type StudyPart = {
  slot: string;
  component: string;
  props: Props;
  items?: string[];
};

export type Study = {
  name: string;
  title: string;
  question: string;
  options: [Look, Look];
  props?: Props;
  items?: string[];
  parts?: StudyPart[];
};

export type StudyGroup = {
  name: string;
  studies: Study[];
};

export function humanizedTitle(name: string): string {
  const words =
    name.includes("-") || name.includes("_") || name.includes(" ")
      ? name.split(/[-_\s]+/).filter(Boolean)
      : name
          .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
          .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
          .split(" ")
          .filter(Boolean);
  return words
    .map((word, i) => {
      if (/^[A-Z0-9]+$/.test(word) && word.slice(1)) return word;
      const lower = word.toLowerCase();
      return i === 0 ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
    })
    .join(" ");
}

export function study(
  name: string,
  question: string,
  a: Look,
  b: Look,
  props?: Props,
  items?: string[],
): Study {
  return {
    name,
    title: humanizedTitle(name),
    question,
    options: [a, b],
    ...(props !== undefined ? { props } : {}),
    ...(items !== undefined ? { items } : {}),
  };
}
