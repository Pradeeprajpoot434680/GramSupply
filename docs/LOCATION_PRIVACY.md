# Location privacy

A courier explicitly shares their location while available or on a shipment. Buyers see recent shipment samples during the delivery leg. Wholesalers see the pickup leg. Administrators and the assigned courier can review authorized operational data. Verification documents use private object storage, and admin access is audited.

OTP values are shown to the authorized issuer in local development only. Server function invocation logs are disabled, and stored codes use a keyed hash. The delivery job removes old location samples. Production retention, location sharing and identity verification policies require owner approval.

The location retention window defaults to seven days and can be configured with `DELIVERY_LOCATION_RETENTION_DAYS`. Optional handover photos use the same private object store. View access follows the corresponding pickup, delivery or return role.
