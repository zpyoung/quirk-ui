import type { ComponentSpec } from "@zpyoung/quirk-core";

export type SnippetTarget = "react" | "vanilla" | "html";

export declare const snippetTargets: readonly SnippetTarget[];

/**
 * Return a complete, standalone source file for one registry component:
 * a default-exported React App, a vanilla ESM module that creates content
 * in #root, or a static HTML page referencing ./quirk.css and ./quirk.js.
 */
export declare function generateSnippet(
  spec: ComponentSpec,
  target: SnippetTarget,
): string;

/**
 * Root tag carrying data-q-component/data-q-part="root" for a component.
 * Accepts a spec or a PascalCase name; Heading reads props.level
 * (default h2), Box/Container/Flex/Grid read the allowlisted props.as
 * (default div), and Text reads props.as ("span" stays inline, else p).
 * tests/fixture.ts imports this rootTag instead of duplicating the map.
 */
export declare function rootTag(
  nameOrSpec: string | ComponentSpec,
  props?: Record<string, unknown>,
): string;
