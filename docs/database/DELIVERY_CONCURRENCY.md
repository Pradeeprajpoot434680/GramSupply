# Delivery concurrency

A live offer is unique per shipment and an accepted assignment is unique per courier. Assignment transitions validate current eligibility under locks. Handover consumes confirmed stock or restores inspected quantities inside the shipment transaction, together with the verification outcome. See [Delivery state machine](../DELIVERY_STATE_MACHINE.md) and [Delivery assignment](../DELIVERY_ASSIGNMENT.md).
