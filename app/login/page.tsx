/** /login – sign-in for every account. On an empty platform it leads to the first set-up. */
import { redirect } from "next/navigation";
import { getServices } from "@/server/http/runtime";
import { LoginForm } from "@/frontend/standalone/LoginForm";

export const dynamic = "force-dynamic";

/** Renders the sign-in form once a LORE account exists. */
export default async function LoginPage() {
  if (await (await getServices()).setup.isOpen()) redirect("/setup");
  return <LoginForm />;
}
