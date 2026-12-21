# Job coordination

PostgreSQL transaction advisory locks serialize scheduler execution creation. Existing scheduled job records keep invocation history. Independent email and storage claims use deterministic due order and `FOR UPDATE SKIP LOCKED`, then commit before provider work. Each invocation claims up to four jobs per queue. Abandoned scheduled invocation records use the existing 30-minute recovery window.
