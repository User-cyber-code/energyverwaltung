"use client";

/**
 * Holds the portal snapshot and runs API calls against it. Every successful
 * call replaces the snapshot with the server's answer; failures show the
 * server's German message in a window of the portal (components/Messages.tsx).
 */
import { useCallback, useMemo, useState } from "react";
import type { PortalSnapshot } from "@/shared/domain";
import { capabilitiesOf, type Capabilities } from "@/shared/permissions";
import type { SnapshotResponse } from "../api/portalApi";
import { showMessage } from "../components/Messages";

export type PortalStore = {
  snapshot: PortalSnapshot;
  capabilities: Capabilities;
  /**
   * Executes an API call. Returns the response on success, or null after
   * showing the error, so callers can simply `if (!result) return;`.
   */
  run: <T>(call: () => Promise<T>) => Promise<T | null>;
};

/** Creates the store from the server-rendered initial snapshot. */
export function usePortal(initial: PortalSnapshot): PortalStore {
  const [snapshot, setSnapshot] = useState(initial);
  const capabilities = useMemo(() => capabilitiesOf(snapshot.session), [snapshot.session]);

  /** Runs a request and takes over the fresh data; returns null after an error, which is shown to the user. */
  const run = useCallback(async <T,>(call: () => Promise<T>): Promise<T | null> => {
    try {
      const result = await call();
      const next = (result as Partial<SnapshotResponse> | null)?.snapshot;
      if (next) setSnapshot(next);
      return result;
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Unerwarteter Fehler.", { title: "Das hat nicht geklappt" });
      return null;
    }
  }, []);

  return { snapshot, capabilities, run };
}
