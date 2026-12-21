# Maintenance Guide

An authorized administrator uses `/admin/operations/maintenance` and supplies an audited reason. New checkout, manual inventory, listing changes, payment initialization, administrator refund retry and settlement creation pause. Existing callbacks and recovery processing continue. Before a full recovery snapshot, drain workers and stop other writes and object deletion explicitly. Reconcile inventory, finance and job state before reopening.
