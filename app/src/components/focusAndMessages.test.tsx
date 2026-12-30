import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as React from 'react';
import { AppError } from '../domain';
import { useFocusKeeper } from '../shell/useFocusKeeper';
import {
  ConfirmProvider, DataTable, DefaultButton, EmptyState, MessagesProvider, Modal, PeoplePicker, PrimaryButton, requestTitleFocus, Section, SlaBadge, TextInput,
  useAction, useConfirm, useDismissQuestion, useMessages
} from './index';

const later = <T,>(value: T, ms: number = 30): Promise<T> => new Promise(resolve => setTimeout(() => resolve(value), ms));

describe('keyboard focus (WCAG 2.4.3)', () => {
  it('keeps a button focused while its action runs, ignores further clicks and sends no form (UX-03)', async () => {
    let finish: (value: string) => void = () => undefined;
    const action = jest.fn(() => new Promise<string>(resolve => { finish = resolve; }));
    const onSubmit = jest.fn((event: React.FormEvent) => event.preventDefault());
    const Form: React.FC = () => {
      const { run, isBusy } = useAction();
      return (
        <form onSubmit={onSubmit}>
          <PrimaryButton type="submit" text="Send" disabled={isBusy} onClick={() => run(action)} />
          <DefaultButton text="Cancel" disabled={isBusy} />
        </form>
      );
    };
    render(<MessagesProvider><Form /></MessagesProvider>);
    const send = screen.getByRole('button', { name: 'Send' });
    // Without a type a button would send the form.
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveAttribute('type', 'button');
    await userEvent.click(send);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(send).toHaveFocus();
    expect(send).toHaveAttribute('aria-disabled', 'true');
    // Buttons without the focus are really switched off.
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await userEvent.click(send);
    await userEvent.keyboard('{Enter}');
    expect(action).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    act(() => finish('ok'));
    await waitFor(() => expect(send).not.toHaveAttribute('aria-disabled'));
    expect(send).toHaveFocus();
  });

  it('can press "Next page" again without going back to it', async () => {
    const Pages: React.FC = () => {
      const [page, setPage] = React.useState(1);
      const [isLoading, setIsLoading] = React.useState(false);
      const next = (): void => {
        setIsLoading(true);
        later(undefined).then(() => { setPage(value => value + 1); setIsLoading(false); }, () => undefined);
      };
      return (
        <DataTable label="Things" items={[page]} columns={[{ key: 'n', header: 'Number', render: item => `Row ${item}` }]} getKey={item => item} isLoading={isLoading}
          paging={{ page, hasNext: page < 3, next, previous: jest.fn() }} />
      );
    };
    render(<Pages />);
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await screen.findByText('Row 2');
    await userEvent.keyboard('{Enter}');
    await screen.findByText('Row 3');
    expect(screen.getByRole('button', { name: 'Next page' })).toHaveFocus();
    expect(screen.getByText('Page 3, 1 row on this page')).toBeInTheDocument();
  });

  it('goes on to the next control when an item vanishes, then to the title of the part', async () => {
    const List: React.FC = () => {
      const root = React.useRef<HTMLDivElement>(null);
      const [items, setItems] = React.useState(['One', 'Two']);
      useFocusKeeper(root);
      return (
        <div ref={root}>
          <Section title="Messages">
            {items.map(item => <div key={item}><button onClick={() => setItems(items.filter(other => other !== item))}>Read {item}</button></div>)}
          </Section>
        </div>
      );
    };
    render(<List />);
    await userEvent.click(screen.getByRole('button', { name: 'Read One' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Read Two' })).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Messages' })).toHaveFocus());
  });

  it('leaves the focus alone when the user clicked somewhere else before', async () => {
    const Part: React.FC<{ isShown: boolean }> = ({ isShown }) => {
      const root = React.useRef<HTMLDivElement>(null);
      useFocusKeeper(root);
      return <div ref={root}><h1>Title</h1><p>Text</p>{isShown && <button>Go</button>}</div>;
    };
    const { rerender } = render(<Part isShown />);
    screen.getByRole('button', { name: 'Go' }).focus();
    await userEvent.click(screen.getByText('Text'));
    await later(undefined);
    rerender(<Part isShown={false} />);
    await later(undefined, 120);
    expect(document.body).toHaveFocus();
  });

  it('opens a form at its first field, a question at its answer, and a dangerous question at "Cancel" (UX-11)', async () => {
    const Page: React.FC = () => {
      const confirm = useConfirm();
      const [isOpen, setIsOpen] = React.useState(false);
      return (
        <>
          <button onClick={() => confirm({ title: 'Delete it?', text: 'Sure?', confirmText: 'Delete', isDanger: true })}>Danger</button>
          <button onClick={() => confirm({ title: 'Publish it?', text: 'Sure?', confirmText: 'Publish' })}>Question</button>
          <button onClick={() => setIsOpen(true)}>Form</button>
          <Modal title="Reason" isOpen={isOpen} onClose={() => setIsOpen(false)} footer={<PrimaryButton text="Send" />}>
            <TextInput label="Why" value="" onChange={jest.fn()} />
          </Modal>
        </>
      );
    };
    render(<ConfirmProvider><Page /></ConfirmProvider>);
    await userEvent.click(screen.getByRole('button', { name: 'Danger' }));
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' })).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await userEvent.click(await screen.findByRole('button', { name: 'Question' }));
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish' })).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await userEvent.click(await screen.findByRole('button', { name: 'Form' }));
    await waitFor(() => expect(screen.getByLabelText('Why')).toHaveFocus());
  });

  it('answers an open question with "Cancel" when another page opens', async () => {
    const answered = jest.fn();
    let dismiss = (): void => undefined;
    const Page: React.FC = () => {
      const confirm = useConfirm();
      dismiss = useDismissQuestion();
      return <button onClick={() => confirm({ title: 'Update tickets?', text: 'Sure?', confirmText: 'Update' }).then(answered)}>Ask</button>;
    };
    render(<ConfirmProvider><Page /></ConfirmProvider>);
    act(() => dismiss());
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    act(() => dismiss());
    await waitFor(() => expect(answered).toHaveBeenCalledWith(false));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('does not cover a dialog with the list of a people field, and opens it with a click or the arrow key', async () => {
    const ana = { id: 3, name: 'Ana Agent', email: 'ana@contoso.com' };
    render(<Modal title="Add agent" isOpen onClose={jest.fn()}><PeoplePicker label="Person" value={[]} onChange={jest.fn()} onSearch={() => later([])} suggestions={[ana]} /></Modal>);
    const field = screen.getByRole('combobox', { name: 'Person' });
    await waitFor(() => expect(field).toHaveFocus());
    await later(undefined, 100);
    expect(screen.queryByText('Ana Agent')).not.toBeInTheDocument();
    await userEvent.keyboard('{ArrowDown}');
    expect(await screen.findByText('Ana Agent')).toBeInTheDocument();
  });

  it('gives a page without content a heading, which takes the focus after navigation (AUT-4, UX-13)', () => {
    requestTitleFocus();
    render(<EmptyState isScreen title="This page does not exist" />);
    expect(screen.getByRole('heading', { level: 1, name: 'This page does not exist' })).toHaveFocus();
  });
});

describe('messages (QA-13)', () => {
  const Actions: React.FC<{ action: () => Promise<string> }> = ({ action }) => {
    const { run } = useAction();
    const messages = useMessages();
    return (
      <>
        <button onClick={() => run(action, { success: 'Settings saved.' })}>Save</button>
        <button onClick={() => messages.clearDone(1000)}>Open next page</button>
      </>
    );
  };

  it('never shows an old success beside a failure', async () => {
    const action = jest.fn().mockResolvedValueOnce('').mockRejectedValueOnce(new AppError('offline', ''));
    render(<MessagesProvider><Actions action={action} /></MessagesProvider>);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/No connection/)).toBeInTheDocument();
    expect(screen.queryByText('Settings saved.')).not.toBeInTheDocument();
  });

  it('keeps a message that was made for the page that opens now, and drops an older one', async () => {
    const now = jest.spyOn(Date, 'now');
    render(<MessagesProvider><Actions action={() => Promise.resolve('')} /></MessagesProvider>);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Settings saved.');
    await userEvent.click(screen.getByRole('button', { name: 'Open next page' }));
    expect(screen.getByText('Settings saved.')).toBeInTheDocument();
    const time = Date.now();
    now.mockImplementation(() => time + 5000);
    await userEvent.click(screen.getByRole('button', { name: 'Open next page' }));
    expect(screen.queryByText('Settings saved.')).not.toBeInTheDocument();
    now.mockRestore();
  });
});

it('says the time left in words, and that it counts working time (QA-11, QA-14)', () => {
  const { container, rerender } = render(<SlaBadge sla={{ state: 'OnTrack', remainingMinutes: 1440 }} />);
  expect(container).toHaveTextContent(/^24 h remaining$/);
  expect(screen.getByTitle('Based on business hours')).toBeInTheDocument();
  rerender(<SlaBadge sla={{ state: 'Breached', remainingMinutes: -790 }} />);
  expect(container).toHaveTextContent(/^13 h 10 min overdue$/);
  rerender(<SlaBadge sla={{ state: 'Breached', remainingMinutes: 0 }} />);
  expect(container).toHaveTextContent(/^Overdue$/);
  rerender(<SlaBadge sla={{ state: 'Paused', remainingMinutes: 60 }} />);
  expect(container).toHaveTextContent(/^SLA paused$/);
});
