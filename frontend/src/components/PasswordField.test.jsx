import { fireEvent, render, screen } from '@testing-library/react';

import PasswordField from './PasswordField';

const input = () => screen.getByLabelText('New password');
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

describe('PasswordField', () => {
  it('is hidden at the start, and the eye shows and hides the same text', () => {
    render(<PasswordField label="New password" name="newPassword" />);
    fireEvent.change(input(), { target: { value: 'My-secret-1' } });
    expect(input()).toHaveAttribute('type', 'password');

    click('Show new password');
    expect(input()).toHaveAttribute('type', 'text');
    expect(input()).toHaveValue('My-secret-1');

    click('Hide new password');
    expect(input()).toHaveAttribute('type', 'password');
    expect(input()).toHaveValue('My-secret-1');
  });

  it('does not send the form', () => {
    const send = jest.fn((event) => event.preventDefault());
    render(
      <form onSubmit={send}>
        <PasswordField label="New password" />
      </form>,
    );

    click('Show new password');

    expect(send).not.toHaveBeenCalled();
  });

  it('shows only its own field when a form has two', () => {
    render(
      <>
        <PasswordField label="Current password" />
        <PasswordField label="New password" />
      </>,
    );

    click('Show current password');

    expect(screen.getByLabelText('Current password')).toHaveAttribute(
      'type',
      'text',
    );
    expect(input()).toHaveAttribute('type', 'password');
  });

  it('keeps the settings for the password manager, the length and the error', () => {
    render(
      <PasswordField
        label="New password"
        autoComplete="new-password"
        minLength={8}
        error="Too short"
      />,
    );

    click('Show new password');

    expect(input()).toHaveAttribute('autocomplete', 'new-password');
    expect(input()).toHaveAttribute('minlength', '8');
    expect(input()).toHaveAttribute('spellcheck', 'false');
    expect(input()).toBeInvalid();
    expect(input()).toHaveAccessibleDescription('Too short');
  });
});
