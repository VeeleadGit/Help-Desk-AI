import { Pivot, PivotItem } from '@fluentui/react';
import * as React from 'react';
import type { IAiOverview } from '../../ai/admin/AiAdminService';
import { Badge, DefaultButton, InlineMessage, Loading, Page, PrimaryButton, Row, Rows, Section, SideLayout, Tile, useAsync } from '../../components';
import { aiAdminStrings as strings } from '../../loc';
import { useAi } from '../../shell/context';
import { useRouter } from '../../shell/router';
import { StateSection, StatusSection, UsageSection } from './ConnectedView';
import styles from './AiAdmin.module.scss';
import { DisconnectSection, type IDisconnected } from './DisconnectSection';
import { ProblemMessage } from './parts';
import { problemText } from './problemText';
import { SetupDialog } from './SetupDialog';
import { finishedParts, type SetupPart } from './SetupSteps';
import { StorageSection } from './StorageSection';
import { TestPanel } from './TestPanel';
import { UpdateSection } from './UpdateSection';

type Tab = 'assistant' | 'azure' | 'data';

/** "AI assistant": a window for the setup, afterwards who may use it, what it may read, and the connection to Azure. */
const AiAdminScreen: React.FC = () => {
  const { admin } = useAi();
  const { location, navigate } = useRouter();
  const overview = useAsync(() => admin.getOverview(), [admin]);
  const [disconnected, setDisconnected] = React.useState<IDisconnected | undefined>();
  const { data, error, reload } = overview;
  const isConnected = data?.info.status === 'connected';
  const tabs: readonly { key: Tab; icon: string; title: string }[] = [
    { key: 'assistant', icon: 'Robot', title: strings.tabAssistant },
    { key: 'azure', icon: 'Globe', title: strings.tabAzure }, { key: 'data', icon: 'Lock', title: strings.tabData }
  ];
  const tab = tabs.find(({ key }) => key === location.query.tab)?.key ?? 'assistant';
  const go = (change: Record<string, string | undefined>): void => navigate('/ai', { query: { ...location.query, ...change }, replace: true });
  const openSetup = (): void => go({ setup: '1' });
  return (
    <Page icon="Robot" title={strings.title} subtitle={strings.subtitle}>
      {error && <ProblemMessage error={error} onRetry={reload} />}
      {!data && !error && <Loading label={strings.loading} />}
      {data && (
        <>
          {disconnected && <DisconnectedMessage result={disconnected} />}
          {data.info.status === 'invalid' && <InvalidConnection overview={data} />}
          <SideLayout nav={
            <Pivot selectedKey={tab} headersOnly aria-label={strings.title} onLinkClick={item => go({ tab: item?.props.itemKey === 'assistant' ? undefined : item?.props.itemKey })}>
              {tabs.map(({ key, icon, title }) => <PivotItem key={key} itemKey={key} headerText={title} itemIcon={icon} />)}
            </Pivot>
          }>
            {tab === 'assistant' && (isConnected ? (
              <>
                <StatusSection overview={data} />
                <div className={styles.pair}>
                  <StateSection overview={data} onChanged={reload} />
                  <UsageSection />
                </div>
              </>
            ) : <StartCard overview={data} onOpen={openSetup} />)}
            {tab === 'azure' && (
              <>
                {isConnected && (
                  <Section icon="Health" tone="success" title={strings.testButton} commands={<DefaultButton text={strings.setupAgain} aria-haspopup="dialog" onClick={openSetup} />}>
                    <p>{strings.s4Text}</p>
                    <TestPanel overview={data} onChanged={reload} />
                  </Section>
                )}
                <UpdateSection overview={data} onChanged={reload} />
              </>
            )}
            {tab === 'data' && (
              <>
                <StorageSection />
                {data.info.connection && <DisconnectSection overview={data} onDone={result => { setDisconnected(result); reload(); }} />}
              </>
            )}
          </SideLayout>
          {location.query.setup === '1' && <SetupDialog overview={data} onChanged={reload} onClose={() => go({ setup: undefined })} />}
        </>
      )}
    </Page>
  );
};
export default AiAdminScreen;

/** Before the connection exists: what the assistant is, and how far the setup is. */
const StartCard: React.FC<{ overview: IAiOverview; onOpen: () => void }> = ({ overview, onOpen }) => {
  const finished = finishedParts(overview);
  const parts = Object.keys(finished) as SetupPart[];
  const isStarted = parts.some(part => finished[part]);
  return (
    <Section icon="Robot" title={strings.journeyTitle} commands={<PrimaryButton text={isStarted ? strings.journeyContinue : strings.journeyStart} aria-haspopup="dialog" onClick={onOpen} />}>
      <p>{strings.journeyText}</p>
      {overview.info.status === 'waiting' && <InlineMessage kind="info">{strings.waitingText}</InlineMessage>}
      <Rows label={strings.journeyTitle}>
        {parts.map((part, index) => (
          <Row key={part} icon={<Tile icon={finished[part] ? 'Accept' : 'Clock'} tone={finished[part] ? 'success' : 'marker'} />} title={`${index + 1}. ${strings[`part_title_${part}`]}`} text={strings[`part_text_${part}`]}>
            <Badge tone={finished[part] ? 'success' : 'neutral'}>{finished[part] ? strings.statusDone : strings.statusOpen}</Badge>
          </Row>
        ))}
      </Rows>
    </Section>
  );
};

const DisconnectedMessage: React.FC<{ result: IDisconnected }> = ({ result }) => (
  <>
    <InlineMessage kind={result.isBackendOff ? 'success' : 'warning'}>{result.text}</InlineMessage>
    {result.costText && <InlineMessage kind="warning">{result.costText}</InlineMessage>}
  </>
);

/** The row in the list was changed, belongs to another place, or its backend does not fit. */
const InvalidConnection: React.FC<{ overview: IAiOverview }> = ({ overview: { info: { problem } } }) => (
  <Section icon="Warning" tone="danger" title={strings.invalidTitle}>
    <InlineMessage kind="error">{problem && problemText(problem)} {strings.invalidText}</InlineMessage>
    {(problem === 'code_site' || problem === 'code_library') && <p>{strings.moveText}</p>}
  </Section>
);
