"use client";

/** Shared look of the pages before the portal: sign-in and invitation (styles `.login-*`). */
import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Brand } from "../components/Brand";
import { LegalLinks } from "./LegalLinks";

/** The lettering above the page's own content, centred on a plain background. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="login-page">
      <div className="login-column">
        <Brand />
        {children}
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
