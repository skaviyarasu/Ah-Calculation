import { isConnectionError } from './connection.ts';

/** What the sign-in page shows when signing in fails: a wrong password and a missing connection need different steps. */
export function signInProblem(message: string | undefined, canReset = false): { title: string; why: string; next: string } {
  if (message && isConnectionError(message))
    return {
      title: 'No connection to the server',
      why: 'Your email and password were not checked.',
      next: 'Next: check your internet connection, or try another network, then tap Sign in again.',
    };
  if (!message || /invalid login credentials/i.test(message))
    return {
      title: 'Email or password is wrong',
      why: 'The server was reached, but this email and password do not match an account.',
      next: `Next: tick Show password and type both again by hand. If it still fails, ${canReset ? 'tap Forgot password' : 'ask your administrator to reset your password'}.`,
    };
  return { title: 'Could not sign you in', why: message, next: 'Next: try again. If it still fails, show this message to your administrator.' };
}
