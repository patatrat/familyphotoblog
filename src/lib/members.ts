/**
 * Matches people who can be told about things: approved, and logged in at least once.
 * Invited people are approved from the start, but shouldn't hear from us until they join.
 * Auth.js sets emailVerified each time someone logs in from an email.
 */
export const HAS_JOINED = { approved: true, emailVerified: { not: null } }
