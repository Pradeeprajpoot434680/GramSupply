import { RecoveryForm } from "@/components/forms/recovery-form";
export default function Page() {
  return (
    <>
      <h1>Account recovery</h1>
      <RecoveryForm mode="request" />
    </>
  );
}
