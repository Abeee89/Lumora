"use client";

import { useState } from "react";

import { apiRequest, type ApiFailure } from "../api-client";
import { Button, FieldError, FormFields, Hint, Label, Panel, TextInput, formId } from "../control";
import { Dialog } from "../dialog";
import { messageFor } from "../messages";
import { requestGoogleReauthToken } from "./google-reauth";

/** A-15 Danger area: FR-007. The confirmation word is fixed by the specification. */
const CONFIRMATION = "DELETE";

function localFailure(code: string, message: string): ApiFailure {
  return { code, message, details: {}, requestId: null, status: 0, retryAfterSeconds: null };
}

/**
 * A-15 Danger area: delete the account. A password account proves with its password; a
 * Google-only account proves with a fresh Google ID token. The typed `DELETE` is required
 * either way. A failure keeps the dialog open with its message (PAGE-SPECIFICATIONS A-15).
 */
export function DeleteAccount({
  hasPassword,
  googleClientId,
  accountEmail,
}: {
  hasPassword: boolean;
  googleClientId: string | null;
  accountEmail: string;
}) {
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [pending, setPending] = useState(false);

  const close = () => {
    setOpen(false);
    setConfirmation("");
    setPassword("");
    setFailure(null);
  };

  const submit = async () => {
    setFailure(null);
    if (confirmation !== CONFIRMATION) {
      setFailure(localFailure("validation_failed", `Type ${CONFIRMATION} to confirm.`));
      return;
    }

    setPending(true);
    let body: { confirmation: string; password?: string; reauthToken?: string };
    if (hasPassword) {
      if (password.length === 0) {
        setPending(false);
        setFailure(localFailure("validation_failed", "Enter your password to confirm."));
        return;
      }
      body = { confirmation, password };
    } else if (googleClientId !== null) {
      try {
        body = { confirmation, reauthToken: await requestGoogleReauthToken(googleClientId) };
      } catch {
        setPending(false);
        setFailure(
          localFailure("invalid_credentials", "Google could not confirm your identity. Try again."),
        );
        return;
      }
    } else {
      setPending(false);
      setFailure(
        localFailure("invalid_credentials", "Google confirmation is unavailable right now."),
      );
      return;
    }

    const result = await apiRequest<{ requestedAt: string }>("/api/app/account/deletion", {
      method: "POST",
      body,
    });
    setPending(false);

    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    window.location.assign("/login?notice=deleted");
  };

  return (
    <Panel tone="error" className="space-y-3">
      <h2 className="text-base font-semibold text-ink">Delete account</h2>
      <p className="text-sm text-ink-2">
        Deleting your account removes your subjects, topics, sessions, plan entries, to-dos,
        notes and exams. Your account is blocked immediately and the data is purged within 30
        days, including backups. This cannot be undone.
      </p>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Delete account
      </Button>

      <Dialog open={open} title={`Delete account ${accountEmail}?`} onClose={close}>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          className="space-y-4"
        >
          <p className="text-sm text-ink-2">
            This permanently deletes your Lumora account and all data it holds.
          </p>

          {failure !== null && (
            <p className="text-sm font-semibold text-error" role="alert">
              {messageFor(failure.code, failure.message)}
            </p>
          )}

          <FormFields>
            {hasPassword ? (
              <div className="space-y-1">
                <Label htmlFor={formId("delete-password")}>Your password</Label>
                <TextInput
                  id={formId("delete-password")}
                  type="password"
                  value={password}
                  onChange={setPassword}
                  autoComplete="current-password"
                />
                <Hint id={formId("delete-password-hint")}>
                  Confirms that it is you and not someone using your open session.
                </Hint>
              </div>
            ) : (
              <p className="text-sm text-ink-2">
                This account signs in with Google. You will be asked to confirm with Google.
              </p>
            )}

            <div className="space-y-1">
              <Label htmlFor={formId("delete-confirmation")}>Type {CONFIRMATION} to confirm</Label>
              <TextInput
                id={formId("delete-confirmation")}
                type="text"
                value={confirmation}
                onChange={setConfirmation}
                autoComplete="off"
                invalid={failure?.code === "validation_failed"}
              />
              {failure?.code === "validation_failed" && (
                <FieldError id={formId("delete-confirmation-error")}>
                  {failure.message}
                </FieldError>
              )}
            </div>
          </FormFields>

          <div className="flex flex-wrap gap-3">
            <Button type="submit" variant="danger" pending={pending}>
              Delete account
            </Button>
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
          </div>
        </form>
      </Dialog>
    </Panel>
  );
}