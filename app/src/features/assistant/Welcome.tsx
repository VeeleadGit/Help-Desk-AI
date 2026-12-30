import * as React from 'react';
import { assistantStrings as strings } from '../../loc';
import styles from './Assistant.module.scss';
import { useAssistant } from './useAssistant';

export const Welcome: React.FC = () => {
  const { assistant, state } = useAssistant();
  return (
    <div>
      <p>{state.access.mode === 'ai' ? strings.welcomeAi : strings.welcomeSearch}</p>
      <h2 className={styles.smallTitle}>{strings.examplesTitle}</h2>
      <ul className={styles.suggestions}>
        {[strings.example1, strings.example2, strings.example3].map(text => (
          // Fills the field only: the user decides whether it is sent.
          <li key={text}><button type="button" className={styles.suggestion} onClick={() => assistant.setText(text)}>{text}</button></li>
        ))}
      </ul>
    </div>
  );
};
