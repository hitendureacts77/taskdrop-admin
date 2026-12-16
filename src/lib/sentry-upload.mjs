// Which Sentry organisation the build's source maps go to (user repo plan 2.24). Read by next.config.mjs, so plain JS.
// Staging reports to the EU organisation: its maps go there once both the EU address and the EU token are set in Vercel.
// Anything else (production, or staging before that) uploads to the old organisation exactly as before. Without this,
// an EU address would leave the maps in the US organisation and EU errors unreadable.

const EU = /^https:\/\/[^@/\s]+@o\d+\.ingest\.de\.sentry\.io\/\d+$/;

/** { org, authToken } for withSentryConfig. A token belongs to one organisation and is never used for the other. */
export function sentryUpload(env) {
  if (EU.test((env.NEXT_PUBLIC_SENTRY_DSN ?? '').trim()) && env.SENTRY_AUTH_TOKEN_TASKDROP_EU) {
    return { org: 'taskdrop-eu', authToken: env.SENTRY_AUTH_TOKEN_TASKDROP_EU };
  }
  return { org: 'hitendu', authToken: env.SENTRY_AUTH_TOKEN };
}
