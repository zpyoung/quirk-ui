// Side-effect-free ESM entry: importing this module never touches the DOM.
export * from "./runtime";
export * from "./generated";
export * from "./toggle";
export { init, destroy, getInstance, isInitialized } from "./init";
export type { InitHandle } from "./init";
