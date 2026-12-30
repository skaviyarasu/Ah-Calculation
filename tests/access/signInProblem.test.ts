import { describe, expect, it } from 'vitest';
import { signInProblem } from '../../src/lib/signInProblem.ts';

describe('sign-in problems', () => {
  it('tells a wrong password from a missing connection', () => {
    expect(signInProblem('Invalid login credentials').title).toBe('Email or password is wrong');
    expect(signInProblem('Failed to fetch').title).toBe('No connection to the server');
    expect(signInProblem('TypeError: Load failed').why).toMatch(/not checked/);
  });
  it('shows any other message as it is', () => {
    expect(signInProblem('User is banned').why).toBe('User is banned');
  });
});
