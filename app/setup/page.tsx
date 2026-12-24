/** /setup – first start: create the first LORE account. Closed as soon as one exists. */
import { redirect } from "next/navigation";
import { getServices } from "@/server/http/runtime";
import { SetupForm } from "@/frontend/standalone/SetupForm";

export const dynamic = "force-dynamic";

/** Renders the form, or sends the visitor to the sign-in page. */
export default async function SetupPage() {
  if (!(await (await getServices()).setup.isOpen())) redirect("/login");
  return <SetupForm />;
}
