# Settlement provider setup

Use `SETTLEMENT_PROVIDER=simulator` in development and `SETTLEMENT_PROVIDER=disabled` for hosted environments. `ENABLE_REAL_SETTLEMENTS` stays false. Seller payables, partner earnings, COD remittance, settlement history and the ledger can be reviewed before a real provider is selected.

Razorpay Route supports marketplace transfers and linked accounts. Determine with the project owner and provider whether the approved model covers seller transfers, delivery partner disbursements, COD cash and order refunds. A payment gateway account alone does not establish permission for each funds flow. Confirm the settlement schedule, beneficiary verification, refund reversals, fees, tax handling, approval model and sandbox capabilities before implementing or activating the real payout adapter. [Razorpay Route](https://razorpay.com/docs/payments/route/)
