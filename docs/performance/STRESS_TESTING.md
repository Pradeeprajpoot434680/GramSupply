# Stress testing

`pnpm perf:stress` ramps the isolated read mix to five, then ten virtual users before ramping down. The bounded profile exercises local contention. It does not establish the saturation point of a hosted deployment.
