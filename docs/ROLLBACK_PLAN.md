# Rollback plan

Pause checkout and scheduled mutations through controlled traffic or a maintenance release if reconciliation or integrity fails. Record timestamps, current deployment, migration state and affected payments. Compare the previous application with the new schema before rolling back. Prefer forward fixes for additive database migrations and preserve financial history.

When recovery requires a database restore, restore into a fresh instance, reconcile payments, inventory, settlements, and object references, and switch traffic only after approval. Keep the previous deployment available until verification is complete.
