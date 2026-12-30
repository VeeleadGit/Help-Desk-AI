jest.mock('./robotFrames', () => ({ LOOKS: 'data:,looks', BODY: 'data:,body', ARM: 'data:,arm' }));

import { act, fireEvent, render } from '@testing-library/react';
import * as React from 'react';
import { greeting } from '../features/requester/HomeScreen';
import { robotGreetings } from './robotGreetings';
import { RobotMark } from './RobotMark';

const setMotion = (isReduced: boolean): void => {
  Object.assign(window, { matchMedia: () => ({ matches: isReduced }) });
};
const load = async (element: React.ReactElement): Promise<HTMLElement> => {
  const { container } = render(element);
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
  return container;
};

describe('the robot', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    Reflect.deleteProperty(window, 'matchMedia');
  });

  it('greets, is silent for a while, and greets again', async () => {
    setMotion(false);
    const robot = await load(<RobotMark size={112} greetings={['Hi, Rita!', 'Hello!']} />);
    expect(robot.textContent).toBe('');
    act(() => { jest.advanceTimersByTime(1300); });
    expect(robot.textContent).toBe('Hi, Rita!');
    act(() => { jest.advanceTimersByTime(5100); });
    expect(robot.textContent).toBe('');
    act(() => { jest.advanceTimersByTime(30100); });
    expect(robot.textContent).toBe('Hello!');
  });

  it('answers a click at once, and is only decoration for a screen reader', async () => {
    setMotion(false);
    const robot = await load(<RobotMark size={112} greetings={['Hi, Rita!']} />);
    fireEvent.click(robot.firstElementChild as Element);
    expect(robot.textContent).toBe('Hi, Rita!');
    expect(robot.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('stays a picture when the person switched movement off', async () => {
    setMotion(true);
    const robot = await load(<RobotMark size={112} greetings={['Hi, Rita!']} />);
    act(() => { jest.advanceTimersByTime(60000); });
    expect(robot.textContent).toBe('');
    expect(robot.querySelectorAll('img')).toHaveLength(1);
  });

  it.each([[8, 'Good morning, Nadia', 'Have a great day ahead!'], [13, 'Good afternoon, Nadia', 'Hope your day is going well!'],
    [18, 'Good evening, Nadia', 'Almost done for today?'], [23, 'Good evening, Nadia', 'Working late? I am here to help.']])('at %i o\'clock', (hour, title, said) => {
    const now = new Date(2026, 11, 29, hour);
    expect(greeting('Kowalczyk, Nadia', now)).toBe(title);
    expect(robotGreetings('Kowalczyk, Nadia', now)).toEqual(['Hi, Nadia!', said, 'Hello! How can I help?']);
  });
});
