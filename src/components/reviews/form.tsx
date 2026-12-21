import type { ReactNode } from "react";
import { reviewAction } from "@/modules/reviews/actions";
import { SupportForm } from "@/components/support/form";
export function ReviewForm(props: {
  action: string;
  id?: string;
  label: string;
  children: ReactNode;
}) {
  return <SupportForm {...props} submitAction={reviewAction} />;
}
