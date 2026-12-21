# Order state machine

Online orders start PENDING_PAYMENT. Capture or approved COD placement transitions orders to PLACED. Seller fulfillment proceeds through ACCEPTED, PROCESSING, PACKED and READY_FOR_PICKUP. Payment and confirmed reservations are required for acceptance. Every order transition creates an immutable history row.

The current cancellation policy lets a shopkeeper cancel payment-pending checkout sessions and store orders in PLACED or ACCEPTED. Sellers can reject PLACED orders and cancel ACCEPTED or PROCESSING orders with a reason. Administrators can review and cancel confirmed orders through READY_FOR_PICKUP. The centralized policy lives in the order module. The Phase 5 handover service controls PICKED_UP, OUT_FOR_DELIVERY and DELIVERED. See [delivery states](DELIVERY_STATE_MACHINE.md). The commercial policy requires owner approval.

For a restricted pre-pickup cancellation, the buyer or seller can submit a reason for administrator review. Administrators open **Pending cancellation reviews** from the order list, then approve by cancelling the order or decline with a reason. Requests and decisions are recorded in the order or audit history.
