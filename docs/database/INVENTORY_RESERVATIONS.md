# Inventory reservations

See [inventory reservation lifecycle](../INVENTORY_RESERVATION.md) for application behavior. Held and confirmed rows contribute to reserved stock. Consumption at pickup reduces on-hand and reserved stock. Release reduces reserved stock without consuming packages. The consistency command compares stored counters to held and confirmed rows and returns up to 100 mismatches.
