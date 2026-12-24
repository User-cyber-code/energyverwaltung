/**
 * Who operates the portal – shown publicly on /impressum and /datenschutz.
 * Empty required fields: both pages say that details are missing.
 * Have both pages checked by a lawyer before customers use the portal.
 */
export const OPERATOR = {
  /** Full company name with legal form, e.g. "Beispiel GmbH". */
  name: "",
  /** Street and number, postcode and town. */
  address: "",
  /** Managing director or owner. */
  representative: "",
  email: "",
  phone: "",
  /** Optional: e.g. "Amtsgericht Musterstadt, HRB 12345". */
  register: "",
  /** Optional: VAT identification number. */
  vatId: "",
  /** Optional: contact of the data protection officer. */
  dataProtectionOfficer: "",
};

/** § 5 DDG: without these the Impressum is not complete. */
export const OPERATOR_COMPLETE = Boolean(OPERATOR.name && OPERATOR.address && OPERATOR.representative && OPERATOR.email && OPERATOR.phone);
