import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { User } from 'firebase/auth';
import { describe, expect, it, vi } from 'vitest';
import { SignedOutLanding } from '../SignedOutLanding';

describe('SignedOutLanding', () => {
  // Verifies fresh signed-out landing state with sign-in, remember toggle, and theme button
  it('renders default sign-in button and handles interactions', async () => {
    const user = userEvent.setup();
    const onSignIn = vi.fn();
    const onToggleRememberMe = vi.fn();
    const onToggleTheme = vi.fn();

    render(
      <SignedOutLanding
        onSignIn={onSignIn}
        rememberMe={true}
        onToggleRememberMe={onToggleRememberMe}
        isSigningIn={false}
        notice={null}
        isDark={false}
        onToggleTheme={onToggleTheme}
      />
    );

    await user.click(screen.getByRole('button', { name: /sign in with google/i }));
    expect(onSignIn).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('checkbox'));
    expect(onToggleRememberMe).toHaveBeenCalledWith(false);

    await user.click(screen.getByRole('button', { name: /switch to dark theme/i }));
    expect(onToggleTheme).toHaveBeenCalledTimes(1);
  });

  // Verifies returning user flow displays Continue as <email>, account switcher, and alert notice
  it('renders remembered user continuation, account switcher, and alert notice', async () => {
    const user = userEvent.setup();
    const onSwitchAccount = vi.fn();
    const rememberedUser = { email: 'tank@example.com' } as User;

    render(
      <SignedOutLanding
        onSignIn={vi.fn()}
        onSwitchAccount={onSwitchAccount}
        rememberedUser={rememberedUser}
        rememberMe={true}
        onToggleRememberMe={vi.fn()}
        isSigningIn={false}
        notice="Session expired"
        isDark={true}
        onToggleTheme={vi.fn()}
      />
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Session expired');
    expect(
      screen.getByRole('button', { name: /continue as tank@example\.com/i })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /use another account/i }));
    expect(onSwitchAccount).toHaveBeenCalledTimes(1);
  });

  // Verifies sign-in button is disabled and shows progress text while signing in
  it('disables buttons and displays loading label during sign-in', () => {
    render(
      <SignedOutLanding
        onSignIn={vi.fn()}
        onSwitchAccount={vi.fn()}
        rememberedUser={{ displayName: 'Alex' } as User}
        rememberMe={false}
        onToggleRememberMe={vi.fn()}
        isSigningIn={true}
        notice={null}
        isDark={false}
        onToggleTheme={vi.fn()}
      />
    );

    expect(screen.getByRole('button', { name: /signing in/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /use another account/i })).toBeDisabled();
  });
});
