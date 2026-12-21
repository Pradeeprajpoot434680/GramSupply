# Order state machine

See the [canonical order state machine](../ORDER_STATE_MACHINE.md). Expected state, actor role and ownership are checked in the transaction that updates the order and appends history. Store cancellation affects its own allocation and order while preserving sibling snapshots.
