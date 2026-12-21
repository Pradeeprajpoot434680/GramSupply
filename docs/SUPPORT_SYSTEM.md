# Support system

Marketplace actors open Support from the role navigation. They can file a ticket, select an order they own or are authorized to serve, reply and attach a private JPEG, PNG or WebP image. The administrator inbox supports filters, priority and assignment to an active administrator. Status transitions are explicit. Requesters can see the status timeline and shared replies. Internal notes and their attachments remain administrative records.

Attachment bytes use private object storage. The endpoint checks the message and ticket before reading the object and audits staff access. The database serializes modifications to each ticket and prevents edits to support messages and transition history. Ticket and reply throttles apply at the actor boundary.
