"use client";

/**
 * Messages and questions of the portal, shown as a window inside the page
 * (never as a browser alert). Any component calls `showMessage` or
 * `askConfirm`; `MessageHost` in the root layout renders them, on top of an
 * open dialog as well.
 */
import { useSyncExternalStore } from "react";
import { AlertTriangle, CheckCircle2, CircleHelp, Info } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Tone = "warning" | "success" | "info" | "question";
type Message = {
  tone: Tone;
  title: string;
  text: string;
  /** Label of the main button. */
  confirmLabel: string;
  /** Called with true for the main button, false when the window is dismissed. */
  close: (confirmed: boolean) => void;
};

const ICONS = { warning: AlertTriangle, success: CheckCircle2, info: Info, question: CircleHelp };

/** Waiting messages; the first one is visible. */
let queue: readonly Message[] = [];
const listeners = new Set<() => void>();

/** Replaces the waiting messages and tells the window on screen. */
function update(next: readonly Message[]): void {
  queue = next;
  for (const listener of listeners) listener();
}

/** Adds a message and resolves when the user has answered it. */
function open(message: Omit<Message, "close">): Promise<boolean> {
  return new Promise((resolve) => {
    const entry: Message = {
      ...message,
      close: (confirmed) => {
        update(queue.filter((item) => item !== entry));
        resolve(confirmed);
      },
    };
    update([...queue, entry]);
  });
}

/** Shows a message with an OK button; without options it is a "please check" hint. */
export function showMessage(text: string, { title = "Bitte prüfen", tone = "warning" }: { title?: string; tone?: Exclude<Tone, "question"> } = {}): void {
  void open({ tone, title, text, confirmLabel: "OK" });
}

/** Asks a yes/no question; resolves true when the user confirms. */
export function askConfirm(title: string, text: string, confirmLabel: string): Promise<boolean> {
  return open({ tone: "question", title, text, confirmLabel });
}

/** Registers a listener for new messages; the returned function removes it again. */
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const NONE: readonly Message[] = [];

/** Renders the current message; mounted once in the root layout. */
export function MessageHost() {
  const [message] = useSyncExternalStore(subscribe, () => queue, () => NONE);
  if (!message) return null;
  const Icon = ICONS[message.tone];
  return (
    <Dialog open onOpenChange={(next) => !next && message.close(false)}>
      <DialogContent className="message-dialog" role="alertdialog" showCloseButton={false}>
        <DialogHeader className="message-head">
          <i className={`message-icon ${message.tone}`}><Icon size={22} /></i>
          <div>
            <DialogTitle>{message.title}</DialogTitle>
            <DialogDescription>{message.text}</DialogDescription>
          </div>
        </DialogHeader>
        <div className="message-actions">
          {message.tone === "question" && <button className="cancel-action" onClick={() => message.close(false)}>Abbrechen</button>}
          <button className="primary" autoFocus onClick={() => message.close(true)}>{message.confirmLabel}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
