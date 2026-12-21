# Delivery assignment

Candidates must be verified and available. They need a fresh shared location, sufficient vehicle weight and volume capacity, and no conflicting active offer or assignment. PostGIS calculates straight-line pickup distance within each partner's service radius. Sort by shortest distance, then longest since the last offer, then partner ID. The admin manual offer uses the same checks and records an audit event.

Dispatch locks the shipment and uses a nonblocking partner row lock to recheck candidate eligibility. Partial unique indexes enforce one outstanding offer or accepted assignment per shipment and one active accepted assignment per partner. Acceptance rechecks location and capacity under the same rows. Declined and expired offers remain in history. The local job retries pending deliveries and expires offers after five minutes.
