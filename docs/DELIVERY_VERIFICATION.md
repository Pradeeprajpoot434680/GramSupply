# Delivery verification

Delivery partners use the existing profile and address forms, configure their vehicle, upload private JPEG, PNG or WebP verification images, and submit them for review. The admin records a decision and reasons for rejection or suspension. Document access checks ownership or admin role and logs administrator access. Replacement resets verification and availability.

The wholesaler issues the pickup and inspected-return codes. The buyer issues the drop-off code. The development-only code response is scoped to the issuing actor. Codes are six digits, keyed with `DELIVERY_OTP_SECRET` or the existing authentication secret, expire in five minutes, and allow five failed attempts. Reissuing a code invalidates the previous code and requires a 30-second interval. Successful verification and its stock or financial effects commit together.
