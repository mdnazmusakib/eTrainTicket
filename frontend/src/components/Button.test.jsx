import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import Button from './Button';

describe('Button', () => {
  it('does not send a form, except with type="submit"', () => {
    const onSubmit = jest.fn((event) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button>Help</Button>
        <Button type="submit">Send</Button>
      </form>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Help' }));
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('is a real link when it opens a page', () => {
    render(<Button to="/login">Log in</Button>, { wrapper: MemoryRouter });

    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute(
      'href',
      '/login',
    );
  });
});
