import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import * as React from 'react';
import { AppError, type IFileUpload, type IPage, type IPerson } from '../domain';
import {
  ConfirmProvider, DataTable, DateInput, donutParts, ErrorBoundary, FilePicker, FormField, type IColumn, MessagesProvider, NumberInput, PeoplePicker,
  RichText, RichTextEditor, SlaBadge, StatCard, Switch, TextInput, useAction, useConfirm, usePagedList
} from '.';
import { chooseOption } from '../testing/chooseOption';
import { mockNarrowScreen } from '../testing/narrowScreen';

interface IRow {
  id: number;
  name: string;
}
const columns: IColumn<IRow>[] = [
  { key: 'name', header: 'Name', render: row => <a href={`#${row.id}`}>{row.name}</a>, isSortable: true },
  { key: 'id', header: 'Number', render: row => row.id, isNumber: true }
];

describe('DataTable', () => {
  it('names rows, sorts, selects, and has no accessibility faults', async () => {
    const [onSort, onSelect] = [jest.fn(), jest.fn()];
    const items = [{ id: 1, name: 'One' }, { id: 2, name: 'Two' }];
    const { container } = render(
      <DataTable label="Things" items={items} columns={columns} getKey={row => row.id} getName={row => row.name}
        sort={{ key: 'name', descending: false }} onSort={onSort} selected={[2, 9]} onSelect={onSelect} />
    );
    expect(screen.getByRole('columnheader', { name: /Name/ })).toHaveAttribute('aria-sort', 'ascending');
    await userEvent.click(screen.getByRole('button', { name: /Name/ }));
    expect(onSort).toHaveBeenCalledWith('name', true);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select One' }));
    expect(onSelect).toHaveBeenLastCalledWith([2, 9, 1]);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select all rows on this page' }));
    // The selection on other pages stays.
    expect(onSelect).toHaveBeenLastCalledWith([9, 1, 2]);
    expect((await axe(container)).violations).toEqual([]);
  });

  it('puts optional columns under the row on narrow screens, and keeps them sortable', async () => {
    const screenWidth = mockNarrowScreen(true);
    const onSort = jest.fn();
    const all: IColumn<IRow>[] = [...columns, { key: 'changed', header: 'Last updated', render: row => `Day ${row.id}`, isOptional: true, isSortable: true }];
    const table = (descending?: boolean): React.ReactElement => (
      <DataTable label="Things" items={[{ id: 1, name: 'One' }]} columns={all} getKey={row => row.id} selected={[]} onSelect={jest.fn()} onSort={onSort}
        sort={descending === undefined ? undefined : { key: 'changed', descending }} />
    );
    const { container, rerender } = render(table());
    expect(screen.queryByRole('columnheader', { name: 'Last updated' })).not.toBeInTheDocument();
    expect(screen.getByRole('term')).toHaveTextContent('Last updated');
    expect(screen.getByRole('definition')).toHaveTextContent('Day 1');
    expect(screen.getByRole('definition').closest('td')).toHaveAttribute('colspan', '3');
    await userEvent.click(within(screen.getByRole('group', { name: 'Sort by' })).getByRole('button', { name: 'Last updated' }));
    expect(onSort).toHaveBeenLastCalledWith('changed', false);
    rerender(table(false));
    await userEvent.click(screen.getByRole('button', { name: /^Last updated\s+sorted, lowest first$/ }));
    expect(onSort).toHaveBeenLastCalledWith('changed', true);
    expect((await axe(container)).violations).toEqual([]);
    // The window gets wide again, or the zoom goes back to 100%.
    act(() => screenWidth.change(false));
    expect(screen.getByRole('columnheader', { name: /Last updated/ })).toBeInTheDocument();
    expect(screen.queryByRole('term')).not.toBeInTheDocument();
    screenWidth.restore();
  });

  it('shows loading, error with retry, and the empty text', async () => {
    const onRetry = jest.fn();
    const base = { label: 'Things', items: [], columns, getKey: (row: IRow) => row.id };
    const { rerender } = render(<DataTable {...base} isLoading />);
    expect(screen.getByText('Loading')).toBeInTheDocument();
    rerender(<DataTable {...base} error={new AppError('throttled', '', { retryAfterSeconds: 9 })} onRetry={onRetry} />);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Try again in 9 seconds.'));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
    rerender(<DataTable {...base} />);
    expect(screen.getByText('No entries')).toBeInTheDocument();
  });

  it('pages forward and back with cursors, and starts again when a filter changes', async () => {
    const load = jest.fn(({ cursor }: { cursor?: string }): Promise<IPage<IRow>> => Promise.resolve(
      cursor ? { items: [{ id: 2, name: 'Two' }] } : { items: [{ id: 1, name: 'One' }], nextCursor: 'p2' }));
    const List: React.FC<{ filter: string }> = ({ filter }) => {
      const list = usePagedList(load, [filter], 1);
      return <DataTable label="Things" items={list.items} columns={columns} getKey={row => row.id} paging={list} isLoading={list.isLoading} />;
    };
    const { rerender } = render(<List filter="a" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Next page' }));
    expect(await screen.findByText('Two')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(await screen.findByText('One')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await screen.findByText('Two');
    rerender(<List filter="b" />);
    expect(await screen.findByText('One')).toBeInTheDocument();
    expect(load).toHaveBeenLastCalledWith({ cursor: undefined, pageSize: 1 });
  });
});

describe('forms', () => {
  it('ties labels, hints and errors to every field', async () => {
    const { container } = render(
      <>
        <TextInput label="Title" value="" onChange={jest.fn()} isRequired error="Enter a title." />
        <NumberInput label="Days" value={3} onChange={jest.fn()} />
        <DateInput label="From" value="2026-12-25" onChange={jest.fn()} hint="First day" />
        <Switch label="Active" checked onChange={jest.fn()} />
        <FormField label="Own" error="Wrong">{({ id, describedBy }) => <input id={id} aria-describedby={describedBy} />}</FormField>
        <PeoplePicker label="Agent" value={[]} onChange={jest.fn()} onSearch={() => Promise.resolve([])} />
        <RichTextEditor label="Reply" value="" onChange={jest.fn()} />
      </>
    );
    expect(screen.getByLabelText('From')).toHaveAccessibleDescription('First day');
    expect(screen.getByLabelText('Own')).toHaveAccessibleDescription('Wrong');
    expect(screen.getByRole('textbox', { name: 'Reply' })).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('gives no number for text that is not a whole number', async () => {
    const onChange = jest.fn();
    const Field: React.FC = () => {
      const [value, setValue] = React.useState<number | undefined>(5);
      return <NumberInput label="Days" value={value} onChange={next => { setValue(next); onChange(next); }} />;
    };
    render(<Field />);
    await userEvent.clear(screen.getByLabelText('Days'));
    expect(onChange).toHaveBeenLastCalledWith(undefined);
    await userEvent.type(screen.getByLabelText('Days'), '12');
    expect(onChange).toHaveBeenLastCalledWith(12);
  });

  it('finds and adds people', async () => {
    const person: IPerson = { id: 3, name: 'Ana Agent', email: 'ana@contoso.com' };
    const onChange = jest.fn();
    render(<PeoplePicker label="Agent" value={[]} onChange={onChange} onSearch={() => Promise.resolve([person])} />);
    await userEvent.type(screen.getByRole('combobox', { name: 'Agent' }), 'ana');
    await chooseOption(/Ana Agent/);
    expect(onChange).toHaveBeenCalledWith([person]);
  });

  it('names refused files and keeps the others', async () => {
    const onChange = jest.fn();
    render(<FilePicker label="Files" files={[]} onChange={onChange} />);
    const files = [new File(['a'], 'note.txt'), new File(['a'], 'tool.exe'), new File([], 'empty.pdf')];
    await userEvent.upload(screen.getByLabelText('Files'), files, { applyAccept: false });
    expect((onChange.mock.lastCall?.[0] as IFileUpload[]).map(file => file.fileName)).toEqual(['note.txt']);
    expect(screen.getByRole('alert')).toHaveTextContent('tool.exe has a file type that is not allowed. empty.pdf is empty.');
  });
});

it('keeps two different files with the same name, unless a new edition replaces the old one', async () => {
  const onChange = jest.fn();
  const old = { fileName: 'Note.txt', content: new File(['a'], 'Note.txt', { lastModified: 1 }) };
  const { rerender } = render(<FilePicker label="Files" files={[old]} onChange={onChange} />);
  const names = (): string[] => (onChange.mock.lastCall?.[0] as IFileUpload[]).map(file => file.fileName);
  await userEvent.upload(screen.getByLabelText('Files'), new File(['b'], 'note.txt', { lastModified: 2 }));
  expect(names()).toEqual(['Note.txt', 'note (2).txt']);
  await userEvent.upload(screen.getByLabelText('Files'), new File(['a'], 'Note.txt', { lastModified: 1 }));
  expect(names()).toEqual(['Note.txt']);
  rerender(<FilePicker label="Files" files={[old]} onChange={onChange} replacesSameName />);
  await userEvent.upload(screen.getByLabelText('Files'), new File(['b'], 'note.txt', { lastModified: 2 }));
  expect(names()).toEqual(['note.txt']);
});

describe('messages and dialogs', () => {
  const Buttons: React.FC<{ action: () => Promise<string> }> = ({ action }) => {
    const { run, isBusy } = useAction();
    const confirm = useConfirm();
    const [answer, setAnswer] = React.useState('');
    return (
      <>
        <button onClick={() => run(action, { success: text => `Saved ${text}` })} disabled={isBusy}>Save</button>
        <button onClick={async () => setAnswer(String(await confirm({ title: 'Delete it?', text: 'Sure?', confirmText: 'Delete' })))}>Ask</button>
        <p>{answer}</p>
      </>
    );
  };
  const show = (action: () => Promise<string>): void => {
    render(<ConfirmProvider><MessagesProvider><Buttons action={action} /></MessagesProvider></ConfirmProvider>);
  };

  it('announces success and explains a broken rule in words', async () => {
    const action = jest.fn().mockResolvedValueOnce('HD-1').mockRejectedValueOnce(new AppError('rule', 'x', { rule: 'categoryRequired', reference: 'abc' }));
    show(action);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await within(await screen.findByRole('status')).findByText(/Saved HD-1/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await within(await screen.findByRole('alert')).findByText(/Select a category first\./)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Reference: abc');
  });

  it('runs an action once when the button is pressed twice', async () => {
    const action = jest.fn(() => new Promise<string>(resolve => setTimeout(() => resolve('x'), 50)));
    show(action);
    await userEvent.dblClick(screen.getByRole('button', { name: 'Save' }));
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('answers a question with the button or the Escape key', async () => {
    show(() => Promise.resolve(''));
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete it?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.getByText('true')).toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await screen.findByRole('dialog', { name: 'Delete it?' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.getByText('false')).toBeInTheDocument());
  });
});

describe('display', () => {
  it('cleans HTML again when it is shown', () => {
    const { container } = render(<RichText html={'<p>Hi<img src="https://track.example/p.png"></p><script>bad()</script>'} />);
    expect(container.querySelector('script, img')).toBeNull();
    expect(screen.getByText('External images are shown as links for privacy.')).toBeInTheDocument();
  });

  it('writes the due state in words', () => {
    const { container, rerender } = render(<SlaBadge sla={{ state: 'AtRisk', remainingMinutes: 45 }} />);
    expect(container).toHaveTextContent('45 min remaining');
    rerender(<SlaBadge sla={{ state: 'Breached', remainingMinutes: -125 }} />);
    expect(container).toHaveTextContent('2 h 5 min overdue');
  });

  it('keeps a fault inside its part of the page', () => {
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const Broken: React.FC = () => {
      throw new Error('HD-7 secret text');
    };
    render(<><ErrorBoundary><Broken /></ErrorBoundary><StatCard label="Open" value={3} /></>);
    expect(screen.getByText('An error occurred')).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();
    const own = quiet.mock.calls.map(call => String(call[0])).filter(text => text.indexOf('[Helpdesk]') === 0);
    expect(own).toEqual(['[Helpdesk] A screen failed: Error']);
    quiet.mockRestore();
  });
});

describe('parts of a total', () => {
  it('puts the smallest parts together, so that five colours are enough', () => {
    const items = [9, 7, 5, 3, 2, 1].map(value => ({ key: `k${value}`, label: `Part ${value}`, value }));
    expect(donutParts(items.slice(0, 5))).toHaveLength(5);
    expect(donutParts(items).map(({ label, value }) => `${label} ${value}`)).toEqual(['Part 9 9', 'Part 7 7', 'Part 5 5', 'Part 3 3', 'Other 3']);
  });
});
