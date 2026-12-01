/**
 * `@synapse-engineering/structures/metrics`: measure real workloads to see which structure suits a
 * task. Probe counters are reliable; timings are indicative.
 *
 * @packageDocumentation
 * @module @synapse-engineering/structures/metrics
 */
export { instrument } from './instrument';
export type { Instrumented } from './instrument';
export type { MethodStats, MetricsRecorder, MetricsReport } from './recorder';
export { compareStructures } from './compare-structures';
export type { ComparisonResult, Workload } from './compare-structures';
export { createRng } from './rng';
export type { ProbeEvent } from '../core/probe';
