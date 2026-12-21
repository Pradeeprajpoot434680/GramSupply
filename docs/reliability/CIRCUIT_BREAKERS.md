# Circuit breakers

Current isolation uses per-request timeouts, bounded queue batches and persisted retry delays. The Razorpay payment scanner stops starting new provider reads when its 45-second scan budget is reached. Storage and mail have independent consumers. A persisted closed, open and half-open circuit and a distributed provider concurrency limit are open.
