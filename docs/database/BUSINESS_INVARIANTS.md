# Business invariants

- A listing's reserved stock is between zero and on-hand stock. Sellable stock is the difference. Held and confirmed reservations account for reserved stock.
- A checkout is bound to the buyer, delivery address, authoritative quote and request identity. It creates all store orders and holds atomically.
- Order-item snapshots preserve package identity, quantities and exact purchase amounts. A state change and its status history use one transaction.
- Refunds are bounded by the captured payment allocation. A late capture does not create a new order.
- A delivery owns one active assignment, and a courier can hold one accepted assignment. Pickup consumes a confirmed reservation once. A return restores inspected sellable units.
- Cash collection, courier earnings and seller payables use unique business sources. An earning or payable belongs to at most one active settlement allocation.
- INR values are exact Decimal amounts. A journal debits and credits equal totals. Its complete set of lines seals when the transaction commits.
