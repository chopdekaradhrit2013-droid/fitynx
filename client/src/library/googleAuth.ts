interface GoogleOAuth2Client {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleAccountsNamespace {
  oauth2: {
    initTokenClient: (config: {
      client_id: string;
      scope: string;
      callback: (response: { access_token?: string; error?: string; error_description?: string }) => void;
      error_callback?: (error: { type?: string; message?: string }) => void;
    }) => GoogleOAuth2Client;
  };
}

declare global {
  interface Window {
    google?: {
      accounts?: GoogleAccountsNamespace;
    };
  }
}

let scriptPromise: Promise<void> | null = null;

/** Lazily loads Google Identity Services script once in the browser. */
export function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Browser environment required"));
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => {
        scriptPromise = null;
        reject(new Error("Failed to load Google Sign-In script"));
      });
      return;
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("Could not load Google Sign-In. Check your internet connection."));
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

/** Opens Google's OAuth popup and resolves with an access token for server verification. */
export async function promptGoogleOAuthToken(clientId: string): Promise<string> {
  await loadGoogleIdentityScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error("Google Sign-In service is unavailable right now.");
  }

  return new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: "openid email profile",
      callback: resp => {
        if (resp.error) {
          reject(new Error(resp.error_description || "Google sign-in was cancelled or denied."));
          return;
        }
        if (!resp.access_token) {
          reject(new Error("Did not receive a Google access token."));
          return;
        }
        resolve(resp.access_token);
      },
      error_callback: err => {
        reject(
          new Error(
            err?.type === "popup_closed"
              ? "Google sign-in window was closed."
              : err?.message || "Google sign-in popup could not be opened."
          )
        );
      },
    });

    client.requestAccessToken({ prompt: "select_account" });
  });
}
