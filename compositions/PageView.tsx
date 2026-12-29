import type { ComponentType, CSSProperties } from "react";
import { QuirkProvider } from "@zpyoung/quirk-ui";
import { tokens } from "../styles";
import type { PageProps, PageSpec } from "./catalog";
import "./page.css";

// Keep the catalog data-only so session replay never imports DOM code or styles.
const renderers = import.meta.glob<ComponentType<PageProps>>("./pages/*.tsx", {
  eager: true,
  import: "default",
});

type Props = Omit<PageProps, "preview"> & { page: PageSpec; preview?: boolean };

export default function PageView({
  page,
  style,
  layout,
  preview = false,
  openPage,
}: Props) {
  const Page = renderers[`./pages/${page.name}.tsx`];
  const theme = {
    ...tokens(style),
    colorScheme: style.dark ? "dark" : "light",
  } as CSSProperties;
  return (
    <QuirkProvider
      className="qp-page"
      style={theme}
      data-composition={page.name}
      data-layout={layout}
      data-progress={style.variants?.["component:Progress"]}
      data-status={style.variants?.["component:Status"]}
      data-field={style.variants?.["component:Field"]}
    >
      <Page
        layout={layout}
        style={style}
        preview={preview}
        openPage={openPage}
      />
    </QuirkProvider>
  );
}
