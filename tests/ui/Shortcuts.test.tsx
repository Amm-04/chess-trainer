import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import { ShortcutsDialog, useShortcutsKey } from '../../src/ui/shell/Shortcuts';

afterEach(cleanup);

function Harness() {
  const [open, setOpen] = useState(false);
  useShortcutsKey(() => setOpen(true));
  return <><input aria-label="Name" /><ShortcutsDialog open={open} onOpenChange={setOpen} /></>;
}

describe('Shortcuts', () => {
  test('"?" opens the list, which names the board and move keys', () => {
    render(<Harness />);
    fireEvent.keyDown(window, { key: '?' });
    const dialog = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    expect(dialog).toHaveTextContent('Flip the board');
    expect(dialog).toHaveTextContent('Previous / next move');
  });

  test('"?" typed into a field does not open it', () => {
    render(<Harness />);
    fireEvent.keyDown(screen.getByLabelText('Name'), { key: '?' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
