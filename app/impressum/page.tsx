/** /impressum – provider identification (§ 5 DDG); public. */
import type { Metadata } from "next";
import { LegalPage, OperatorDetails } from "@/frontend/standalone/LegalPage";
import { OPERATOR } from "@/shared/legal";

export const metadata: Metadata = { title: "Impressum | LORE Energieportal" };

export default function ImpressumPage() {
  return (
    <LegalPage title="Impressum">
      <h2>Angaben gemäß § 5 DDG</h2>
      <OperatorDetails />
      {OPERATOR.register && <><h2>Registereintrag</h2><p>{OPERATOR.register}</p></>}
      {OPERATOR.vatId && <><h2>Umsatzsteuer-Identifikationsnummer</h2><p>{OPERATOR.vatId}</p></>}
    </LegalPage>
  );
}
