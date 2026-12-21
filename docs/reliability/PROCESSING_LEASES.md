# Processing leases

A claim increments its generation and records a five-minute lease in database time. Additional consumers skip live leases and can claim expired work. Completion and retry statements match the original row, attempt generation, active state and live lease. An expired final claim becomes a dead letter. Storage replay increases the attempt limit while preserving the monotonically increasing generation.

Workers handle bounded jobs within the lease. There is no heartbeat extension. An expired worker can still finish a remote call, so externally repeated operations use stable identity or a reference check.
