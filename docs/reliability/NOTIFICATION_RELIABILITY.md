# Notification reliability

In-app notifications commit with the business transaction. Opt-in email stores a short generic message keyed by notification ID. Account links stay sealed while queued and are sent only while their current token is valid. Obsolete delivery offers are discarded. Sign-in OTP continues to use synchronous email. SMS and push are outside the implemented channels.
