/**
 * Who operates the portal – shown publicly on /impressum and /datenschutz.
 *
 * SAMPLE VALUES ("Muster…", zeros): no company is registered yet. Replace all of
 * them before customers use the portal; never enter another company's details.
 * Empty fields keep their label and stay blank on the page.
 * Have both pages checked by a lawyer.
 */
export const OPERATOR = {
  name: "Musterfirma GmbH",
  /** Street and number, postcode and town. */
  address: "",
  email: "",
  phone: "+49 000 0000000",
  /** Managing director or owner. */
  representative: "Max Mustermann",
  registerCourt: "Amtsgericht Musterstadt",
  registerNumber: "HRB 00000",
  vatId: "DE000000000",
  /** Responsible for the content (§ 18 Abs. 2 MStV). */
  contentResponsible: "Max Mustermann",
  dataProtectionOfficer: "Erika Mustermann",
};
