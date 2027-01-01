/** Window with a form: heading, fields, and "Abbrechen" beside the one main button. */
import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Frame of a small form: title, explanation, fields, cancel and save button. */
export function FormDialog({ title, text, submitLabel, canSubmit = true, onSubmit, onClose, extra, className = "", children }: {
  title: string;
  /** One sentence below the heading. */
  text: string;
  submitLabel: string;
  canSubmit?: boolean;
  onSubmit: () => void;
  onClose: () => void;
  /** Left side of the footer, e.g. "Löschen". */
  extra?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={`form-dialog ${className}`}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{text}</DialogDescription>
        </DialogHeader>
        {children}
        <div className="editor-footer">
          {extra ?? <span />}
          <div>
            <button className="cancel-action" onClick={onClose}>Abbrechen</button>
            <button className="primary" disabled={!canSubmit} onClick={onSubmit}>{submitLabel}</button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Labelled text field. */
export function TextField({ label, value, onChange, hint, ...input }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return (
    <label>
      <span>{label}</span>
      <input value={value} onChange={(event) => onChange(event.target.value)} {...input} />
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** Labelled choice from a fixed list. */
export function SelectField<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly T[]; onChange: (value: T) => void }) {
  return (
    <label>
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => <option key={option}>{option}</option>)}
      </select>
    </label>
  );
}
