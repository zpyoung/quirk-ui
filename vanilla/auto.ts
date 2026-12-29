// Auto-initialising bundle entry (quirk.js). Importing it initialises declarative markup.
import { factories } from "./generated";
import { init, destroy } from "./init";

export * from "./index";

const globalScope = globalThis as unknown as { Quirk?: unknown };
if (!globalScope.Quirk) {
  globalScope.Quirk = Object.freeze({ init, destroy, factories });
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => init(document), {
      once: true,
    });
  } else {
    init(document);
  }
}
