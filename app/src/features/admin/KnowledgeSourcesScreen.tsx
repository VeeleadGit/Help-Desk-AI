import * as React from 'react';
import {
  AsyncView, Badge, Caption, EmptyState, formatDate, ItemCard, ItemCards, Page, PrimaryButton, Section, SelectInput, TextInput, Tile, useAction, useAsync, useConfirm
} from '../../components';
import { type IInspectedSite, type IKnowledgeSource, MAX_KNOWLEDGE_SOURCES } from '../../domain';
import { adminStrings as strings, format, sharedStrings } from '../../loc';
import { useApp } from '../../shell/context';
import styles from './Admin.module.scss';

const nameOf = ({ siteTitle, libraryTitle }: IKnowledgeSource): string => `${siteTitle} / ${libraryTitle}`;

/** Which SharePoint libraries are knowledge. Only owners of the site; the documents themselves are managed in SharePoint. */
const KnowledgeSourcesScreen: React.FC = () => {
  const { services: { sources }, site } = useApp();
  const confirm = useConfirm();
  const { run, isBusy } = useAction();
  const list = useAsync(() => sources.list(), [sources]);
  const [address, setAddress] = React.useState('');
  const [found, setFound] = React.useState<IInspectedSite | undefined>();
  const [libraryId, setLibraryId] = React.useState('');
  const { origin } = new URL(site.siteUrl);
  const count = list.data?.length ?? 0;
  const isForeign = !!address.trim() && address.trim().toLowerCase().indexOf(`${origin}/`.toLowerCase()) !== 0;

  const check = (): void => {
    run(() => sources.inspect(address), {
      onSuccess: result => {
        setFound(result);
        setLibraryId(result.chosenId ?? result.libraries[0]?.id ?? '');
      }
    }).catch(() => undefined);
  };
  const add = (target: IInspectedSite): void => {
    run(() => sources.add(target, libraryId), {
      success: items => format(strings.sourcesAdded, nameOf(items[items.length - 1])),
      ruleTexts: { sourceKnown: strings.sourcesKnown, sourceLimit: strings.sourcesLimit },
      onSuccess: items => {
        list.setData(items);
        setFound(undefined);
        setAddress('');
      }
    }).catch(() => undefined);
  };
  const remove = async (source: IKnowledgeSource): Promise<void> => {
    if (await confirm({ title: strings.sourcesRemoveTitle, text: format(strings.sourcesRemoveText, nameOf(source)), confirmText: strings.remove, isDanger: true })) {
      await run(() => sources.remove(source), { success: format(strings.sourcesRemoved, nameOf(source)), onSuccess: list.setData });
    }
  };

  return (
    <Page icon="Library" title={strings.sourcesTitle} subtitle={strings.sourcesHint}>
      <div className={styles.split}>
      <Section icon="Add" title={strings.sourcesAdd}>
        <form className={styles.add} onSubmit={event => {
          event.preventDefault();
          if (found) {
            add(found);
          } else {
            check();
          }
        }}>
          <TextInput label={strings.sourcesAddress} hint={found ? format(strings.sourcesFound, found.title) : format(strings.sourcesAddressHint, origin)} value={address} disabled={isBusy}
            error={isForeign ? format(strings.sourcesForeign, `${origin}/`) : undefined} onChange={text => {
              setAddress(text);
              setFound(undefined);
            }} />
          {found && found.libraries.length > 0 && (
            <SelectInput label={strings.sourcesLibrary} value={libraryId} onChange={setLibraryId} options={found.libraries.map(({ id, title, documents }) => ({ key: id, text: `${title} (${documents})` }))} />
          )}
          {found && found.libraries.length > 0
            ? <PrimaryButton type="submit" iconProps={{ iconName: 'Add' }} text={strings.sourcesAdd} disabled={isBusy || !libraryId} />
            : <PrimaryButton type="submit" iconProps={{ iconName: 'Search' }} text={strings.sourcesCheck} disabled={isBusy || !address.trim() || isForeign} />}
        </form>
        {found && found.libraries.length === 0 && <p className={styles.note}>{strings.sourcesNoLibraries}</p>}
        <h3 className={styles.howTitle}>{strings.sourcesHow}</h3>
        <ul className={styles.how}>
          <li><Tile icon="Library" tone="info" /><span><strong>{strings.sourcesHow1}</strong><Caption>{strings.sourcesHow1Text}</Caption></span></li>
          <li><Tile icon="Shield" tone="success" /><span><strong>{strings.sourcesHow2}</strong><Caption>{strings.sourcesAccess}</Caption></span></li>
          <li><Tile icon="Robot" /><span><strong>{strings.sourcesHow3}</strong><Caption>{strings.sourcesHow3Text}</Caption></span></li>
        </ul>
      </Section>
      <Section icon="Library" tone="info" title={strings.sourcesTitle} commands={
        <span className={styles.quota}>
          {format(strings.sourcesCount, count, MAX_KNOWLEDGE_SOURCES)}
          <span aria-hidden="true"><i style={{ width: `${Math.min(100, (count / MAX_KNOWLEDGE_SOURCES) * 100)}%` }} /></span>
        </span>
      }>
        <AsyncView state={list} isEmpty={items => items.length === 0} empty={<EmptyState icon="Library" title={strings.sourcesNone} text={strings.sourcesNoneHint} />}>
          {items => (
            <ItemCards label={strings.sourcesTitle}>
              {items.map(source => (
                <ItemCard key={`${source.siteId}|${source.libraryId}`} picture={<Tile icon="Library" tone="info" />} state={<Badge tone="success">{strings.sourcesInUse}</Badge>}
                  title={<a className={styles.link} href={source.libraryUrl} target="_blank" rel="noopener noreferrer" data-interception="off">{source.libraryTitle}<span className={styles.hidden}> {sharedStrings.opensInNewTab}</span></a>}
                  tags={[source.siteTitle]} text={`${strings.sourcesAddedBy} ${source.addedBy}`}
                  foot={
                    <>
                      <span>{strings.sourcesAddedAt} {formatDate(source.addedAt)}</span>
                      <button type="button" className={styles.remove} disabled={isBusy} aria-label={format(strings.sourcesRemove, nameOf(source))} onClick={() => { remove(source).catch(() => undefined); }}>{strings.remove}</button>
                    </>
                  } />
              ))}
            </ItemCards>
          )}
        </AsyncView>
      </Section>
      </div>
    </Page>
  );
};
export default KnowledgeSourcesScreen;
