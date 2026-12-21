# Lock ordering

Acquire the acting user row first on actor-backed mutations. Checkout effects lock buyer, checkout, stores sorted by ID and then listings sorted by ID. Expiry starts with the checkout lock and takes the same stock locks. Delivery handover locks the checkout, shipment, store and listing rows before updating stock or money. Settlement creation locks the recipient before allocating payables or earnings. Ledger account initialization sorts account codes.

Payment provider event rows serialize event replay. Capture and expiry both converge on the checkout lock. Keep external network calls outside these transactions.
