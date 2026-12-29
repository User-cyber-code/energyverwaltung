import { describe, expect, it } from "vitest";
import { DEFAULT_EMPLOYEE_RIGHTS } from "@/shared/domain";
import { capabilitiesOf } from "@/shared/permissions";

const customer = (customerRole: "Administrator" | "Bearbeiter" | "Leser" | "Buchhaltung / Prüfer") =>
  capabilitiesOf({ accessMode: "customer", customerRole, employeeRights: null });

describe("capabilitiesOf", () => {
  it("gives the LORE service team every capability", () => {
    expect(capabilitiesOf({ accessMode: "service", customerRole: "Leser", employeeRights: null })).toEqual({
      isService: true,
      isAdmin: false,
      canDirectEdit: true,
      canUpload: true,
      canCheckReadings: true,
      canManageEmployees: true,
      seesDashboard: true,
      seesPortfolio: true,
      seesAccounting: true,
      seesSettings: true,
      usesAi: true,
      canReadMeters: true,
      canRequestChanges: true,
      canSignForCompany: false, // only the customer signs
      canSendBills: true,
      locationIds: null,
    });
  });

  it("matches the customer role matrix of the original portal", () => {
    expect([customer("Administrator").canDirectEdit, customer("Administrator").canUpload]).toEqual([true, true]);
    expect([customer("Bearbeiter").canDirectEdit, customer("Bearbeiter").canUpload]).toEqual([true, true]);
    expect([customer("Buchhaltung / Prüfer").canDirectEdit, customer("Buchhaltung / Prüfer").canUpload]).toEqual([false, true]);
    expect([customer("Leser").canDirectEdit, customer("Leser").canUpload]).toEqual([false, false]);
  });

  it("does not let a customer administrator role manage employees without the admin login", () => {
    expect(customer("Administrator").canManageEmployees).toBe(false);
    expect(capabilitiesOf({ accessMode: "admin", customerRole: "Leser", employeeRights: null }).canManageEmployees).toBe(true);
  });

  it("derives employee capabilities from the granted rights, not from the role", () => {
    const caps = capabilitiesOf({
      accessMode: "customer",
      customerRole: "Administrator",
      employeeRights: { ...DEFAULT_EMPLOYEE_RIGHTS, contractsEdit: false, invoicesUpload: false },
    });
    expect(caps.canDirectEdit).toBe(false);
    expect(caps.canUpload).toBe(false);
  });
});
