# GramSupply for Android and iOS

This Expo and React Native app has its own source, dependencies, navigation, and build commands. The Next.js website stays at the repository root. Both clients use the same GramSupply API, PostgreSQL data, and business services.

## Run locally

Use Node.js 22.12 or later and pnpm. From the repository root, start PostgreSQL, SeaweedFS, and Mailpit, apply migrations, then start the website and API.

```sh
pnpm install --frozen-lockfile
docker compose up -d --wait
pnpm db:deploy
pnpm dev --hostname 0.0.0.0 --port 3001
```

Use the existing local `.env` and the fictional accounts in `LOCAL-DEMO-CREDENTIALS.md`. For a fresh database, follow the root README to configure and seed the development environment. Email sign-in codes arrive in [Mailpit](http://127.0.0.1:8025).

Copy `apps/mobile/.env.example` to `apps/mobile/.env.local` if you need to override the server address.

| Target                                             | API URL                                     |
| -------------------------------------------------- | ------------------------------------------- |
| Android Studio emulator                            | `http://10.0.2.2:3001`                      |
| iOS Simulator with the API running on the same Mac | `http://127.0.0.1:3001`                     |
| Physical phone on the same network as the API      | `http://<development-computer-LAN-IP>:3001` |

Run `pnpm --filter @gramsupply/mobile start` and open the app with an Expo client compatible with SDK 56. For a native development build, run `pnpm --filter @gramsupply/mobile android` with Android Studio and the Android SDK or `pnpm --filter @gramsupply/mobile ios` on a Mac with Xcode. Use an HTTPS API URL for release builds.

## Mobile workflows

- Shoppers can register, request password recovery, manage addresses, search nearby products, save and remove listings, manage the cart, use cash checkout or the development payment simulator, reorder, request cancellation, and track deliveries.
- Wholesalers can add catalog packages to an owned store, receive stock, fulfill orders, and issue pickup or inspected-return codes.
- Delivery partners can share location, accept offers, report problems, verify handovers, and confirm cash receipt.
- Administrators can inspect orders, dispatch deliveries, record cash remittance, and manage support conversations.
- All roles can use their assigned support workflow in the app. Private attachments open through the website.

Use the website for Google sign-in, Razorpay payment, store onboarding, and the broader administration tools. The app links to the website checkout when native simulated online payments are unavailable. Sign in on the website with the same account to use that handoff. The mobile app uses password and email OTP sign-in with revocable sessions stored in Expo SecureStore.

## Checks

```sh
pnpm --filter @gramsupply/mobile typecheck
pnpm --filter @gramsupply/mobile build
```

The build command exports Android and iOS bundles under `apps/mobile/dist`. The Android and iOS commands compile native development builds using each platform's toolchain.

### Mobile API acceptance test

Use a dedicated disposable loopback database named `gramsupply_mobile_browser`. Apply migrations and seed fictional delivery fixtures with `SEED_MODE=development`, `SEED_DELIVERY_DEMO=true`, and the local payment provider. Keep Mailpit running and make sure the demo delivery partner has a fresh location and is the only available partner for the fixture. Build the backend with `pnpm build`, set `MOBILE_TEST_DATABASE_URL` to the isolated database, and run `pnpm test:mobile`.

The test starts its own local backend and checks mobile bearer login, OTP replay rejection, cart and COD fulfillment, courier handovers, remittance, inspected returns, restocking, scoped support and logout. It changes the isolated fixture data and is separate from a physical device or simulator UI check.
