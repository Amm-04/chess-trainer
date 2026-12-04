import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Button } from '../../src/ui/kit/Button';
import { cn } from '../../src/ui/kit/cn';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '../../src/ui/kit/Dialog';
import { EmptyState } from '../../src/ui/kit/EmptyState';
import { Switch } from '../../src/ui/kit/Switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../src/ui/kit/Tabs';

afterEach(cleanup);

describe('kit', () => {
  test('cn joins classes and lets later Tailwind utilities win', () => {
    expect(cn('px-2 text-muted', false && 'hidden', 'px-4')).toBe('text-muted px-4');
  });

  test('Button defaults to type="button" and is marked as a kit component', () => {
    render(<Button variant="primary">Go</Button>);
    const b = screen.getByRole('button', { name: 'Go' });
    expect(b).toHaveAttribute('type', 'button');
    expect(b).toHaveAttribute('data-slot', 'button');
  });

  test('EmptyState shows title, body and runs its action', () => {
    const onClick = vi.fn();
    render(<EmptyState title="Nothing here" body="Import a game." action={{ label: 'Import games', onClick }} />);
    expect(screen.getByRole('heading', { name: 'Nothing here' })).toBeInTheDocument();
    expect(screen.getByText('Import a game.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Import games' }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  test('EmptyState without an action renders no button', () => {
    render(<EmptyState title="Nothing here" body="Later." />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  test('Switch toggles', () => {
    const onChange = vi.fn();
    render(<Switch aria-label="Sound" onCheckedChange={onChange} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Sound' }));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  test('Tabs switch panels', () => {
    render(
      <Tabs defaultValue="a">
        <TabsList><TabsTrigger value="a">A</TabsTrigger><TabsTrigger value="b">B</TabsTrigger></TabsList>
        <TabsContent value="a">Panel A</TabsContent>
        <TabsContent value="b">Panel B</TabsContent>
      </Tabs>,
    );
    expect(screen.getByText('Panel A')).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'B' }), { button: 0 });
    expect(screen.getByText('Panel B')).toBeInTheDocument();
  });

  test('Dialog opens from its trigger and has an accessible title', () => {
    render(
      <Dialog>
        <DialogTrigger asChild><Button>Open</Button></DialogTrigger>
        <DialogContent>
          <DialogTitle>Resign?</DialogTitle>
          <DialogDescription>The game ends as a loss.</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    const dialog = screen.getByRole('dialog', { name: 'Resign?' });
    expect(dialog).toHaveClass('-translate-x-1/2', '-translate-y-1/2', 'animate-pop-in');
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  // Tailwind v4 translate/scale utilities set the individual `translate`/`scale` properties,
  // which compose with `transform`; a keyframe animating `transform` would offset the element.
  test('kit keyframes never animate `transform`', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    const keyframes = css.match(/@keyframes[^{]+\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g) ?? [];
    expect(keyframes.map(k => k.split('{')[0].trim())).toEqual(
      ['@keyframes page-in', '@keyframes fade-in', '@keyframes pop-in'],
    );
    for (const k of keyframes) expect(k).not.toMatch(/(^|[^-\w])transform\s*:/);
  });
});
