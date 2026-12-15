import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';
import { Explorer } from './explorer';

it('explains missing Web Bluetooth support', () => {
  render(<Explorer />, { wrapper: MemoryRouter });
  expect(screen.getByText(/does not support Web Bluetooth/)).toBeDefined();
  expect(screen.getByRole('button', { name: 'Connect adapter' })).toHaveProperty(
    'disabled',
    true,
  );
});

it('runs commands against the emulator', async () => {
  const user = userEvent.setup();
  render(<Explorer />, { wrapper: MemoryRouter });
  await user.click(screen.getByRole('button', { name: 'Use emulator' }));
  await screen.findByRole('heading', { name: 'Emulator' });

  await user.click(screen.getByRole('button', { name: /ATI/ }));
  expect(await screen.findByText('ATI: ELM327 v1.5')).toBeDefined();
  await user.click(screen.getByRole('button', { name: /0100/ }));
  expect(await screen.findByText('0100: 1e 39 80 01')).toBeDefined();

  await user.click(screen.getByRole('button', { name: 'Disconnect' }));
  expect(screen.getByRole('status').textContent).toBe('Not connected');
});
