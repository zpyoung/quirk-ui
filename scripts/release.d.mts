import type { Buffer } from "node:buffer";
import type { SpawnSyncReturns } from "node:child_process";
import type { ComponentSpec } from "@zpyoung/quirk-core";
import type { BudgetsFile } from "./audit.mjs";

export { BASELINE_COMPONENTS, ROOT } from "./audit.mjs";

export interface RunCommandOptions {
  cwd?: string;
  env?: Record<string, string>;
  label?: string;
}

export interface ExportCoverage {
  react: Set<string>;
  vanilla: Set<string>;
  factories: Set<string>;
  html: Set<string>;
}

export interface BundleMeasurement {
  sizeBytes: number;
  gzipBytes: number;
  files: readonly string[];
}

export type MeasurementKey =
  "singleControl" | "interactive" | "standaloneBundle" | "stylesCss";

export type BundleMeasurements = Record<MeasurementKey, BundleMeasurement>;

export interface BundleLeakage {
  singleControl: string[];
  interactive: string[];
  singleControlGraph: string[];
  editorLazy: string[];
  editorLazyChunks: string[];
}

export interface CreateConsumersOptions {
  workDir: string;
  tarballs: readonly string[] | ReadonlyMap<string, string>;
  registry: readonly ComponentSpec[];
  root?: string;
}

export interface CreateConsumersResult {
  reactDir: string;
  vanillaDir: string;
  staticDir: string;
  extractedDir: string;
  single: ComponentSpec;
  specNames: string[];
  map: Map<string, string>;
}

export interface InstallConsumerOptions {
  offline?: boolean;
}

export interface MeasureBundlesOptions {
  workDir: string;
  registry: readonly ComponentSpec[];
  map: ReadonlyMap<string, string>;
}

export interface MeasureBundlesResult {
  measurements: BundleMeasurements;
  leakage: BundleLeakage;
  single: string;
  interactive: string;
}

export interface ReleaseReport {
  generatedAt: string;
  tarballs: string[];
  components: string[];
  measurements: Partial<BundleMeasurements>;
  leakage: BundleLeakage;
  warnings: string[];
  violations: string[];
  workDir: string;
}

export interface RunReleaseOptions {
  root?: string;
  skipBuild?: boolean;
  skipBrowser?: boolean;
  offline?: boolean;
  updateBudgetFile?: boolean;
  workDir?: string | null;
  keepWorkDir?: boolean;
}

export declare function runCommand(
  command: string,
  args: readonly string[],
  options?: RunCommandOptions,
): SpawnSyncReturns<Buffer>;

/** Build (unless skipped) and pack the four archives into artifacts/. */
export declare function ensurePacked(options?: {
  root?: string;
  skipBuild?: boolean;
}): string[];

export declare function tarballMap(
  tarballs: readonly string[],
): Map<string, string>;

/** Registry specs from the built core package. */
export declare function loadRegistry(root?: string): Promise<ComponentSpec[]>;

/** Public export coverage: React names, vanilla factories, HTML snippet coverage. */
export declare function loadCoverage(
  root?: string,
  registry?: readonly ComponentSpec[] | null,
): Promise<ExportCoverage>;

/** Every registry spec must produce a runnable snippet per target, public imports only. */
export declare function auditSnippets(
  registry: readonly ComponentSpec[] | null | undefined,
): Promise<string[]>;

export declare function pickSpec(
  registry: readonly ComponentSpec[] | null | undefined,
  preferred: readonly string[],
): ComponentSpec | null;

export declare function pickInteractiveSpec(
  registry: readonly ComponentSpec[] | null | undefined,
): ComponentSpec | null;

/**
 * Write (but do not install) the three isolated consumers under workDir:
 * react-consumer, vanilla-consumer and static-consumer.
 */
export declare function createConsumers(
  options: CreateConsumersOptions,
): Promise<CreateConsumersResult>;

/** Isolated-consumer scaffold gate. */
export declare function auditConsumerScaffold(
  workDir: string,
  registry?: readonly ComponentSpec[] | null,
): string[];

/** Clean offline-capable install of the packed tarballs in one consumer. */
export declare function installConsumer(
  dir: string,
  options?: InstallConsumerOptions,
): void;

export declare function installConsumers(
  workDir: string,
  options?: InstallConsumerOptions,
): void;

/** Installed tree must contain no React runtime, JSX runtime or lucide-react. */
export declare function assertNoFrameworkInConsumer(dir: string): string[];

/** Runnable compilation: type-check then bundle each npm consumer. */
export declare function buildConsumers(workDir: string): void;

/** Fail on missing/empty/zero measurements so a bundle-filter miss cannot pass as 0 bytes. */
export declare function assertNonEmptyMeasurements<
  T extends Partial<Record<MeasurementKey, BundleMeasurement>>,
>(measurements: T): T;

/** Build single-control and interactive library entries; measure all bundles. */
export declare function measureBundles(
  options: MeasureBundlesOptions,
): MeasureBundlesResult;

/** Record measured baselines and reset limits to 125% of baseline. */
export declare function updateBudgets(
  measurements: Readonly<
    Record<string, { sizeBytes: number; gzipBytes: number }>
  >,
  budgetsFile?: string,
): BudgetsFile;

export declare function runRelease(
  options?: RunReleaseOptions,
): Promise<ReleaseReport>;
