/** Signals engine: pure detectors, de-duplication and scheduling. Client-safe. */
export * from "./types";
export { SIGNALS_CONFIG } from "./config";
export { severityFor, signalKey } from "./build";
export { selectNew, type RecentSignal } from "./dedupe";
export * from "./schedule";
export * from "./detectors/pools";
export * from "./detectors/trades";
export * from "./detectors/holders";
export * from "./detectors/stocks";
export * from "./detectors/sectors";
export * from "./detectors/risk";
