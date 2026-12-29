import type { Buffer } from "node:buffer";
import type { ComponentSpec } from "@zpyoung/quirk-core";

export declare const ROOT: string;
export declare const BASELINE_COMPONENTS: readonly string[];
export declare const EXPECTED_PACKAGES: readonly string[];
export declare const REQUIRED_SHIPPED_FILES: Readonly<
  Record<string, readonly string[]>
>;
export declare const FRAMEWORK_FREE_PACKAGES: ReadonlySet<string>;
export declare const FORBIDDEN_DEPENDENCIES: readonly string[];
export declare const FORBIDDEN_IMPORTS: readonly string[];

export interface PackageJson {
  name?: string;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  [key: string]: unknown;
}

export interface SpecCoverage {
  react?: Iterable<string> | null;
  vanilla?: Iterable<string> | null;
  factories?: Iterable<string> | null;
  html?: Iterable<string> | null;
}

export interface BudgetLimit {
  maxBytes?: number;
  maxGzipBytes?: number;
}

export interface BudgetBaseline {
  sizeBytes: number;
  gzipBytes: number;
}

export interface BudgetsFile {
  limits: Record<string, BudgetLimit>;
  baselines?: Record<string, BudgetBaseline>;
  description?: string;
  [key: string]: unknown;
}

export interface SizeMeasurement {
  sizeBytes?: number;
  gzipBytes?: number;
  files?: readonly string[];
}

export interface BundleChunk {
  fileName: string;
  isEntry?: boolean;
  isDynamicEntry?: boolean;
  imports?: readonly string[];
  dynamicImports?: readonly string[];
  modules?: readonly string[];
}

export type BundleGraph =
  readonly BundleChunk[] | { chunks: readonly BundleChunk[] };

export interface TarballPackageInfo {
  path: string;
  pkg: PackageJson;
  files: string[];
  usedSpecifiers: Set<string>;
}

export interface TarballAuditResult {
  violations: string[];
  warnings: string[];
  packages: Map<string, TarballPackageInfo>;
}

export interface SourceAuditResult {
  violations: string[];
  warnings: string[];
  usedSpecifiers: Set<string>;
}

export interface DeclaredMachinesResult {
  violations: string[];
  unused: string[];
}

export interface ModulePackagesResult {
  machines: string[];
  engine: string[];
}

/** Violations for React/JSX/lucide imports or a client directive in `text`. */
export declare function findFrameworkLeakage(
  text: string,
  where?: string,
): string[];

export declare function collectImportSpecifiers(text: string): Set<string>;

/**
 * CSS must be flattenable for static serving: no external or root-absolute
 * font/asset URLs and no bare-package @imports. Relative url() targets are
 * checked against `fileExists` when supplied (packed-tarball file set).
 */
export declare function auditCss(
  text: string,
  where?: string,
  fileExists?: ((url: string) => boolean) | null,
): string[];

/**
 * True when the spec example satisfies the accessibility contract: an
 * explicitly decorative no-name component, a generic name/content prop at
 * the top level, or the component-specific string props the contract names
 * as the name source.
 */
export declare function exampleHasAccessibleName(spec: ComponentSpec): boolean;

/** Per-spec contract checks. `coverage` may hold react/vanilla/html name sets. */
export declare function auditSpec(
  spec: ComponentSpec,
  coverage?: SpecCoverage | null,
): string[];

/** Registry gate: every baseline component present, every spec fully covered. */
export declare function auditRegistryCoverage(
  specs: readonly ComponentSpec[] | null | undefined,
  coverage?: SpecCoverage | null,
  options?: { baseline?: readonly string[] },
): string[];

/** Packed package.json rules: no workspace:/link: specifiers; framework-free packages stay clean. */
export declare function auditPackageJson(
  pkg: PackageJson,
  options?: { frameworkFree?: boolean },
): string[];

export declare function declaredMachines(
  packages: readonly PackageJson[] | null | undefined,
): Set<string>;

/**
 * Compare declared @zag-js machine packages with the specifiers actually
 * imported by shipped/source code. Undeclared imports are violations;
 * declared-but-unused machines are returned as `unused` (warnings by
 * default, violations with strictUnused).
 */
export declare function auditDeclaredMachines(
  packages: readonly PackageJson[],
  usedSpecifiers: Iterable<string> | null | undefined,
  options?: { strictUnused?: boolean },
): DeclaredMachinesResult;

export declare function gzipSize(data: string | Uint8Array): number;

export declare function loadBudgets(file?: string): BudgetsFile;

/** measurements: { key: { sizeBytes, gzipBytes } }; budgets: { limits: { key: { maxBytes, maxGzipBytes } } } */
export declare function checkBudgets(
  measurements:
    | Readonly<Record<string, SizeMeasurement | null | undefined>>
    | null
    | undefined,
  budgets:
    BudgetsFile | Readonly<Record<string, BudgetLimit>> | null | undefined,
): string[];

/** Component names (quoted) found in a bundle that are not in `allowed`. */
export declare function scanComponentLeakage(
  bundleText: string,
  allowedNames: Iterable<string> | null | undefined,
  allNames: Iterable<string> | null | undefined,
): string[];

/** Machine and editor-engine package ids found in bundle module ids. */
export declare function modulePackages(
  moduleIds: Iterable<string> | null | undefined,
): ModulePackagesResult;

/**
 * A single-control entry must be self-contained: its static or lazy graph
 * may not pull in any other @zag-js machine (the adapter package is not a
 * machine) or the optional editor engine.
 */
export declare function auditSingleControlGraph(graph: BundleGraph): string[];

/**
 * The editor entry must keep the optional ProseMirror engine out of its
 * static graph and load it only from lazy (dynamic) chunks, which must
 * actually be present.
 */
export declare function auditLazyEditorGraph(graph: BundleGraph): string[];

/** File names of dynamic chunks carrying editor-engine modules. */
export declare function lazyEngineChunks(graph: BundleGraph): string[];

export declare function findTarballs(dir: string): string[];

export declare function listTarballFiles(tgz: string): string[];

export declare function readTarFile(tgz: string, entry: string): Buffer;

export declare function readTarPackageJson(tgz: string): PackageJson;

export declare function extractTarball(tgz: string, destDir: string): string;

/** Inspect packed archives: expected packages, shipped files, leakage, CSS assets. */
export declare function auditTarballs(
  dir: string,
  options?: { root?: string | null },
): TarballAuditResult;

/** Source-level graph audit for core/vanilla/css plus declared-machine usage across ui. */
export declare function auditSources(root?: string): SourceAuditResult;
