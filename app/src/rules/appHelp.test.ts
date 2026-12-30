import { findAppHelp, findSmallTalk } from './appHelp';

describe('questions about the helpdesk app', () => {
  it.each([
    ['How do I see the status of my ticket in this helpdesk?', 'status'], ['Where can I find my tickets?', 'status'],
    ['Who is working on my ticket?', 'status'], ['How do I create a ticket?', 'create'], ['raise a new ticket', 'create'],
    ['How can I attach a screenshot to my ticket?', 'files'], ['Can I reopen a ticket?', 'reopen'],
    ['My ticket is urgent, what can I do?', 'escalate'], ['How do I close my ticket?', 'close'],
    ['When will my ticket be resolved?', 'due'], ['Do I get an email about my ticket?', 'updates'],
    ['How do I reply on a ticket?', 'reply'], ['I want to talk to an agent', 'person'], ['How can I contact the helpdesk?', 'person'],
    ['What can you do?', 'assistant'], ['How does this app work?', 'assistant'],
    ['What is TAT?', 'tat'], ['What does 55 min of 9 h 3 min mean?', 'tat'], ['What does Awaiting response mean?', 'statuses'],
    ['Who can see my questions?', 'privacy'], ['Is this chat private?', 'privacy'], ['Who can see my tickets?', 'privacy'], ['How many questions can I ask per day?', 'limits'],
    ['How do I become an agent?', 'roles'], ['How can I switch my role?', 'roles'], ['Where do your answers come from?', 'sources'],
    ['Can I attach a screenshot here?', 'chatFiles'], ['Which files can I attach?', 'chatFiles'], ['How do I upload an image?', 'chatFiles'],
    ['Is my screenshot stored?', 'privacy'], ['Can my manager see my questions?', 'privacy'], ['Is this chat recorded?', 'privacy'],
    ['What is SLA?', 'tat'], ['Can I delete my ticket?', 'close'], ['Which file types can I upload?', 'chatFiles'], ['Can you read PDF files?', 'chatFiles'],
    ['How do I reply to the agent?', 'person'], ['Are you a robot?', 'assistant'], ['Can I trust your answers?', 'sources'],
    ['What are the ticket statuses?', 'statuses'], ['What is the difference between resolved and closed?', 'statuses'], ['What does an agent do?', 'roles']
  ])('%s', (question, topic) => {
    expect(findAppHelp(question)).toBe(topic);
  });

  it.each([
    'How do I install Adobe Photoshop?', 'What is the weather in Chennai tomorrow?', 'My printer is urgent', 'How do I upload a file to SharePoint?',
    'VPN error 809', 'Teams call quality is bad', 'Who can see my calendar?', 'How do I attach a file in Outlook?',
    'How do I get administrator rights on my laptop?', 'Is my laptop secure?', 'Hello, my printer does not print',
    'Can my manager see my OneDrive files?', 'How do I record a Teams meeting?', 'Can I trust this email?', 'How do I delete my browser history?',
    'I cannot open files from the network drive', 'Which files are stored in SharePoint?', 'Where is my file on OneDrive saved?'
  ])('leaves other questions alone: %s', question => {
    expect(findAppHelp(question)).toBeUndefined();
  });

  it.each([
    ['Hi', 'greeting'], ['Hello!', 'greeting'], ['Good morning team', 'greeting'], ['Thanks', 'thanks'], ['ok, thank you very much.', 'thanks'],
    ['Hi, my VPN does not work', undefined], ['Thank you for the ticket, but the printer is still broken', undefined], ['Good headset for Teams', undefined]
  ])('small talk: %s', (text, topic) => {
    expect(findSmallTalk(text)).toBe(topic);
  });
});
