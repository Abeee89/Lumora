"use client";

/**
 * Google re-authentication for the A-15 Danger area (FR-007).
 *
 * `DeleteAccountInput.reauthToken` is a Google ID token: the adapter verifies it against
 * Google's JWKS and binds its `sub` to the stored provider link (PROF-04). The token is
 * obtained with Google Identity Services, loaded only when a Google-only account opens
 * the confirm step, so password accounts never touch a third-party script.
 */
interface CredentialResponse {
  credential?: string;
}

interface GsiId {
  initialize(config: { client_id: string; callback: (response: CredentialResponse) => void }): void;
  prompt(): void;
}

interface GsiWindow {
  google?: { accounts?: { id?: GsiId } };
}

const SCRIPT_ID = "lumora-gsi";
const SCRIPT_SRC = "https://accounts.google.com/gsi/client";

function gsiId(): GsiId | null {
  // Google Identity Services augments `window` and ships no types; this is the one place
  // that reads the global, so every other read stays checked.
  const host = window as unknown as GsiWindow;
  return host.google?.accounts?.id ?? null;
}

async function loadGsi(): Promise<void> {
  if (gsiId() !== null) return;
  const existing = document.getElementById(SCRIPT_ID);
  if (existing === null) {
    const loaded = Promise.withResolvers<void>();
    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => loaded.resolve();
    script.onerror = () => loaded.reject(new Error("gsi_load_failed"));
    document.head.appendChild(script);
    await loaded.promise;
  } else {
    const loaded = Promise.withResolvers<void>();
    existing.addEventListener("load", () => loaded.resolve(), { once: true });
    await loaded.promise;
  }
  if (gsiId() === null) throw new Error("gsi_unavailable");
}

/** Resolves the ID token Google issues for the current browser session. */
export async function requestGoogleReauthToken(clientId: string): Promise<string> {
  await loadGsi();
  const id = gsiId();
  if (id === null) throw new Error("gsi_unavailable");
  const credential = Promise.withResolvers<string>();
  id.initialize({
    client_id: clientId,
    callback: (response) => {
      const token = response.credential;
      if (typeof token === "string" && token.length > 0) {
        credential.resolve(token);
        return;
      }
      credential.reject(new Error("gsi_no_credential"));
    },
  });
  id.prompt();
  return credential.promise;
}