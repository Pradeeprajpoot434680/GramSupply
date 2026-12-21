import type { ComponentProps } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const variants = cva("button", {
  variants: {
    variant: {
      primary: "button-primary",
      outline: "button-outline",
      quiet: "button-quiet",
    },
  },
  defaultVariants: { variant: "primary" },
});

type ButtonVariant = VariantProps<typeof variants>["variant"];

export function buttonVariants(variant?: ButtonVariant) {
  return variants({ variant });
}

export function Button({
  className,
  variant,
  type = "button",
  asChild = false,
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant; asChild?: boolean }) {
  const Component = asChild ? Slot : "button";
  return (
    <Component
      data-slot="button"
      className={cn(buttonVariants(variant), className)}
      {...(asChild ? {} : { type })}
      {...props}
    />
  );
}
