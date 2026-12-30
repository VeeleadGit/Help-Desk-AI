import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/**
 * Clicks an entry of an open list or people picker. Fluent UI places the list first and accepts clicks a moment later;
 * a test that clicks at once fails now and then with "pointer-events: none".
 */
export async function chooseOption(name: string | RegExp): Promise<void> {
  const option = await screen.findByRole('option', { name });
  // user-event checks this before it does anything, so a refused click can simply be repeated.
  await waitFor(() => userEvent.click(option));
}
