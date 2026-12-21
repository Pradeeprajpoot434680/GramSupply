import "server-only";
import { emailProvider } from "@/modules/email/provider";

export async function sendLoginCode(email: string, code: string) {
  await emailProvider().send({
    to: email,
    subject: "Your GramSupply sign-in code",
    text: `Your GramSupply sign-in code is ${code}. It expires in five minutes. If you did not request this code, you can ignore this email.`,
  });
}
