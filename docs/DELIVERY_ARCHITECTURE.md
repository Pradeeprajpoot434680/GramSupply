# Delivery architecture

A store order becomes a shipment when the seller marks it ready. Creation runs in the same database transaction as the order transition. One delivery belongs to one store order. A delivery has many historical offers, status events, verification records, location samples, proofs and issues. Each completed shipment has one earning and each completed order has one seller payable.

The delivery uses immutable pickup and drop-off snapshots, order charges, and package facts. The seller can confirm measured weight and volume before offering an incomplete shipment. A secured jobs endpoint and a local command handle older ready orders, dispatch, expiry, settlement holds, and retention. Fulfillment and finance share the existing Next.js and Prisma application.
