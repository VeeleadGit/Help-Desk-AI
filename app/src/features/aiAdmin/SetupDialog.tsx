import * as React from 'react';
import { DefaultButton, PrimaryButton, TaskDialog } from '../../components';
import { aiAdminStrings as strings, sharedStrings } from '../../loc';
import { StateSection } from './ConnectedView';
import { finishedParts, type IStepProps, type SetupPart, SetupTasks } from './SetupSteps';

const PARTS: readonly SetupPart[] = ['options', 'approval', 'azure', 'start'];

/** The setup of the assistant in one window with four steps. It can be closed at any time and goes on where it stopped. */
export const SetupDialog: React.FC<IStepProps & { onClose: () => void }> = ({ overview, onChanged, onClose }) => {
  const finished = finishedParts(overview);
  const next = PARTS.find(part => !finished[part]) ?? 'start';
  const [chosen, setChosen] = React.useState<SetupPart | undefined>();
  React.useEffect(() => {
    // A finished step leads to the next one.
    setChosen(undefined);
  }, [next]);
  const current = chosen ?? next;
  const index = PARTS.indexOf(current);
  const isLast = index === PARTS.length - 1;
  return (
    <TaskDialog title={strings.dialogTitle} text={strings.dialogText} icon="Robot" isOpen onClose={onClose} current={current} onStep={key => setChosen(key as SetupPart)}
      steps={PARTS.map(key => ({ key, title: strings[`part_title_${key}`], isDone: finished[key] }))}
      status={<DefaultButton text={finished.start ? sharedStrings.close : strings.finishLater} onClick={onClose} />}
      buttons={
        <>
          <DefaultButton text={sharedStrings.back} disabled={index === 0} onClick={() => setChosen(PARTS[index - 1])} />
          {isLast
            ? <PrimaryButton text={strings.finish} disabled={!finished.start} onClick={onClose} />
            : <PrimaryButton text={strings.continue} disabled={!finished[current]} onClick={() => setChosen(PARTS[index + 1])} />}
        </>
      }>
      <SetupTasks key={current} overview={overview} onChanged={onChanged} part={current} />
      {isLast && finished.start && <StateSection overview={overview} onChanged={onChanged} />}
    </TaskDialog>
  );
};
