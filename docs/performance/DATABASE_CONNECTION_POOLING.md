# Database connection pooling

The application reuses its Prisma client within an instance. Hosted requests use the configured transaction pooler and migrations use the direct or session connection. See [Database](../DATABASE.md) for connection parameters. Track active, waiting and available connections during staging load. Local process count and hosted serverless concurrency have different connection budgets.
