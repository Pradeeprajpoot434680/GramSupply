# Reliability architecture

```mermaid
flowchart TD
  Mutation[Commerce mutation] --> Transaction[PostgreSQL transaction]
  Transaction --> Business[Business rows]
  Transaction --> Intent[Email or storage intent]
  Worker[Local worker or authenticated hosted scheduler] --> Claim[Claim due rows and issue lease]
  Intent --> Claim
  Claim --> Consumer[Validate relevance and call provider]
  Consumer --> Outcome[Fenced completion, retry or dead letter]
  Outcome --> Operations[Administrator job history and dead-letter view]
```

Provider network calls run outside commerce transactions. Payment and refund reconciliation retains original receipt identity and existing financial locks.
