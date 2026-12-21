import Link from "next/link";
import { RegisterForm } from "@/components/forms/auth-form";
import { publicRole } from "@/modules/auth/validation";
export const metadata = { title: "Create an account" };
export default async function Register({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const selected = publicRole.safeParse((await searchParams).role);
  return (
    <>
      <h1>Create an account</h1>
      <p>Join as a shopkeeper, wholesaler or delivery partner.</p>
      <RegisterForm role={selected.data} />
      <p>
        Already registered? <Link href="/login">Log in</Link>
      </p>
    </>
  );
}
