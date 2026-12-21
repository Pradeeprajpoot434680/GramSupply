# Delivery tracking

Couriers can record a location on demand or enable sharing while an active delivery screen is open. The application limits update frequency and stores the latest courier point and a retained set of shipment samples. The tracking screen shows the last available sample and its timestamp during the authorized leg. Browser GPS depends on user consent, device availability and an open foreground screen.

Pickup and drop-off links use the original pins. Leaflet shows available location samples. Distances are PostGIS geodesic estimates. Actual road distance and estimated arrival times remain unavailable without a routing provider.

Arrival checks use a recent accurate sample when available. A courier can record an audited exception for unavailable GPS, poor accuracy or a difference between the mapped pin and the address. Adjust the development geofence with `DELIVERY_ARRIVAL_RADIUS_METERS`.
