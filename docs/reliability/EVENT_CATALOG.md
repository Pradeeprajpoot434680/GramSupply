# Event catalog

| Durable event or intent | Producer | Consumer | Identity |
|---|---|---|---|
| Account verification or reset mail | Account token transaction | Email consumer | Outbox UUID plus account token identity |
| Password changed mail | Password reset transaction | Email consumer | Outbox UUID |
| Commerce notification email | Notification service inside originating transaction | Email consumer | Notification UUID |
| Cleanup detached image | Image replacement or unlink transaction | Storage consumer | Private storage object key |
| Recover interrupted upload | Managed upload before object write | Storage consumer | Private storage object key |

These are typed domain records. There is no public generic event payload or cross-aggregate ordering guarantee.
