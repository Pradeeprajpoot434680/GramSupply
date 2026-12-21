# Saga workflows

Checkout state, inventory reservations, payment attempts, refund records and settlement batches persist the relevant workflow steps. Recovery observes these records and provider receipts. Interrupted storage uploads have an explicit compensating cleanup record. There is no separate general-purpose saga execution engine.
