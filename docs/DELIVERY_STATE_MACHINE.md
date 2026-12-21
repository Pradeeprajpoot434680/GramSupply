# Delivery state machine

The normal sequence is Pending assignment → Offered → Assigned → En route to pickup → Arrived at pickup → Picked up → Out for delivery → Arrived at drop-off → Delivered. Offers may be declined, expire, or be released by an administrator before pickup. A confirmed pickup advances the linked order and consumes its inventory reservations. Verified drop-off completes the assignment, posts finance events, and updates the order and checkout in the same transaction.

Failed states remain visible. Before pickup, an administrator may release the assignment for another partner. After pickup, an administrator directs a store return. Read [delivery returns](DELIVERY_RETURNS.md) and [verification](DELIVERY_VERIFICATION.md).
