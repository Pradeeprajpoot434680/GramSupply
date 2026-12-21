# Local payment simulator

Set `PAYMENT_PROVIDER=local`, apply migrations and run `pnpm dev`. Place an online order and choose a successful or failed simulation on the payment page. Failure retains your cart. Choose Retry payment to reacquire available stock. The expanded test scenarios support pending, duplicate delivery, delayed capture and expiry. For delayed capture, wait at least three seconds and select Refresh status.

The simulator generates persisted events and runs the shared payment transition service. It works without API credentials. The protected development routes accept a JSON `outcome` for eligible local payments and refunds. Refund outcomes are `success`, `failure` and `pending`. The admin refund screen can also process a local refund. Simulator functionality is disabled in production even when the provider configuration names the simulator.
