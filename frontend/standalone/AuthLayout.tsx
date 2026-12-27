"use client";

/** Shared look of the pages before the portal: sign-in and invitation (styles `.login-*`). */
import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { TOWNS, type MapPoint } from "@/shared/places";
import { Brand } from "../components/Brand";
import { EuropeMap } from "../components/map/EuropeMap";
import type { Margins, Size } from "../components/map/projection";
import { LegalLinks } from "./LegalLinks";

/** Part of Europe behind the form. */
const CENTRAL_EUROPE: MapPoint[] = [[3, 45.5], [18, 55]];

/** Every known city as a tiny light. */
const CITY_LIGHTS = TOWNS.map((town) => town.at);

/** The form covers the left side of a wide screen; on a narrow one the map runs over both edges instead of getting tiny. */
function roomForForm({ width, height }: Size): Margins {
  if (width > 1100) return { left: 480, right: 40, top: 0, bottom: 0 };
  const beyondEdge = -Math.max(0, (height - width) / 2);
  return { left: beyondEdge, right: beyondEdge, top: 0, bottom: 0 };
}

/** The page's own content on a card over a night map of Europe. Anyone can open these pages, so the map shows large cities and never a customer's locations. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="login-page">
      <EuropeMap focus={CENTRAL_EUROPE} margins={roomForForm} maxScale={4} lit={{ DE: "main", AT: "more", NL: "more", CH: "more" }} glimmer={CITY_LIGHTS} />
      <div className="login-column">
        <Brand />
        <div className="login-card">{children}</div>
        <LegalLinks />
      </div>
    </main>
  );
}

type PasswordFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "onChange"> & {
  id: string;
  label: string;
  onChange: (value: string) => void;
};

/** Labelled password input with a button that shows or hides the text. */
export function PasswordField({ label, onChange, ...input }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <label htmlFor={input.id}>{label}</label>
      <div className="login-password">
        <input {...input} type={visible ? "text" : "password"} onChange={(e) => onChange(e.target.value)} />
        <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? "Passwort verbergen" : "Passwort anzeigen"}>
          {visible ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      </div>
    </>
  );
}

/** Error message inside the form; screen readers announce it. */
export function FormError({ message }: { message: string }) {
  return message ? <p className="login-error" role="alert">{message}</p> : null;
}
