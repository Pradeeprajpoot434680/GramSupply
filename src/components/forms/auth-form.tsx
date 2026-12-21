"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Eye, EyeOff, Store, Truck, Warehouse } from "lucide-react";
import {
  useForm,
  type FieldError,
  type UseFormRegisterReturn,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { beginPasswordLogin, registerAction } from "@/modules/auth/actions";
import { signIn } from "next-auth/react";
import { loginSchema, registrationSchema } from "@/modules/auth/validation";
import { publicRoles, roles, type PublicRole } from "@/modules/auth/roles";

const roleIcons = {
  SHOPKEEPER: Store,
  WHOLESALER: Warehouse,
  DELIVERY_PERSON: Truck,
};
function Field({
  label,
  registration,
  error,
  type = "text",
  autoComplete,
}: {
  label: string;
  registration: UseFormRegisterReturn;
  error?: FieldError;
  type?: string;
  autoComplete?: string;
}) {
  const [show, setShow] = useState(false);
  const password = type === "password";
  const id = registration.name;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className={password ? "password-input" : undefined}>
        <input
          id={id}
          type={password && show ? "text" : type}
          autoComplete={autoComplete}
          {...registration}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        {password && (
          <button
            className="password-toggle"
            type="button"
            aria-label={
              show
                ? `Hide ${label.toLowerCase()}`
                : `Show ${label.toLowerCase()}`
            }
            onClick={() => setShow(!show)}
          >
            {show ? <EyeOff size={19} /> : <Eye size={19} />}
          </button>
        )}
      </div>
      {error && (
        <p id={`${id}-error`} className="field-error">
          {error.message}
        </p>
      )}
    </div>
  );
}

export function LoginForm({
  googleEnabled,
  pendingOtp,
}: {
  googleEnabled: boolean;
  pendingOtp: boolean;
}) {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  });
  const [error, setError] = useState("");
  const [otpStep, setOtpStep] = useState(pendingOtp);
  const [verifying, setVerifying] = useState(false);
  if (otpStep) {
    return (
      <form
        className="form-stack"
        onSubmit={async (event) => {
          event.preventDefault();
          const otp = new FormData(event.currentTarget).get("otp");
          setVerifying(true);
          setError("");
          try {
            const result = await signIn("credentials", {
              otp,
              redirect: false,
              callbackUrl: "/account",
            });
            if (result?.ok && !result.error) {
              router.replace("/account");
              return;
            }
            setError(
              "The code is incorrect, expired, or has reached the attempt limit.",
            );
          } catch {
            setError("Unable to verify the code. Please try again.");
          }
          setVerifying(false);
        }}
      >
        <p>
          Enter the six-digit code sent to your email. It expires in five
          minutes.
        </p>
        <div className="field">
          <label htmlFor="otp">Email sign-in code</label>
          <input
            id="otp"
            name="otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
          />
        </div>
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" disabled={verifying}>
          {verifying ? "Verifying…" : "Verify code"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={verifying}
          onClick={() => {
            setError("");
            setOtpStep(false);
          }}
        >
          Start over
        </Button>
      </form>
    );
  }
  return (
    <form
      className="form-stack"
      noValidate
      onSubmit={handleSubmit(async (data) => {
        setError("");
        try {
          const result = await beginPasswordLogin(data);
          if (result.message) setError(result.message);
          else setOtpStep(true);
        } catch {
          setError("Unable to sign in. Please try again.");
        }
      })}
    >
      <Field
        label="Email address"
        type="email"
        registration={register("email")}
        error={errors.email}
        autoComplete="email"
      />
      <Field
        label="Password"
        type="password"
        registration={register("password")}
        error={errors.password}
        autoComplete="current-password"
      />
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Sending code…" : "Log in"}
      </Button>
      {googleEnabled && (
        <Button
          type="button"
          variant="outline"
          disabled={isSubmitting}
          onClick={() => {
            setError("");
            void signIn("google", { callbackUrl: "/login" }).catch(() => {
              setError("Unable to start Google sign-in. Please try again.");
            });
          }}
        >
          Continue with Google
        </Button>
      )}
    </form>
  );
}

export function RegisterForm({ role }: { role?: PublicRole }) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof registrationSchema>>({
    resolver: zodResolver(registrationSchema),
    defaultValues: { role: role ?? "SHOPKEEPER", terms: false },
  });
  const [error, setError] = useState("");
  return (
    <form
      className="form-stack"
      noValidate
      onSubmit={handleSubmit(async (data) => {
        setError("");
        try {
          const result = await registerAction(data);
          if (result) setError(result.message);
        } catch {
          setError("Unable to create an account. Please try again.");
        }
      })}
    >
      <fieldset>
        <legend>Choose your role</legend>
        <div className="role-options">
          {publicRoles.map((option) => {
            const Icon = roleIcons[option];
            return (
              <label key={option} className="role-option">
                <input type="radio" value={option} {...register("role")} />
                <span>
                  <Icon size={21} />
                  <strong>{roles[option].title}</strong>
                  <small>{roles[option].description}</small>
                </span>
              </label>
            );
          })}
        </div>
        {errors.role && <p className="field-error">{errors.role.message}</p>}
      </fieldset>
      <div className="form-grid">
        <Field
          label="Full name"
          registration={register("name")}
          error={errors.name}
          autoComplete="name"
        />
        <Field
          label="Phone number"
          type="tel"
          registration={register("phone")}
          error={errors.phone}
          autoComplete="tel"
        />
        <Field
          label="Email address"
          type="email"
          registration={register("email")}
          error={errors.email}
          autoComplete="email"
        />
        <Field
          label="Password"
          type="password"
          registration={register("password")}
          error={errors.password}
          autoComplete="new-password"
        />
        <Field
          label="Confirm password"
          type="password"
          registration={register("confirmPassword")}
          error={errors.confirmPassword}
          autoComplete="new-password"
        />
      </div>
      <label className="check-row">
        <input type="checkbox" {...register("terms")} />
        <span>
          I accept the <Link href="/terms">Terms</Link> and{" "}
          <Link href="/privacy">Privacy Policy</Link>.
        </span>
      </label>
      {errors.terms && <p className="field-error">{errors.terms.message}</p>}
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}
