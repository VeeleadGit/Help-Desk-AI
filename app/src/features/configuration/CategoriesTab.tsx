import * as React from 'react';
import {
  AsyncView, categoryIcon, DataTable, DefaultButton, EmptyState, IconButton, ItemCard, ItemCards, Modal, PrimaryButton, RowMenu, Section, Switch, TextInput, Tile, useAction, useAsync, useConfirm
} from '../../components';
import type { AppError, ICategory, ISubCategory } from '../../domain';
import { configurationStrings as strings, format, sharedStrings } from '../../loc';
import { useServices } from '../../shell/context';
import { useRouter } from '../../shell/router';
import styles from './Configuration.module.scss';
import { moveEntry, planOrder } from './model';
import { ActiveBadge, ItemError } from './parts';

const MAX_NAME = 100;

interface IData {
  categories: ICategory[];
  subCategories: ISubCategory[];
}

/** Categories in the order that requesters see, and the sub-categories of the chosen one. */
export const CategoriesTab: React.FC = () => {
  const { configuration } = useServices();
  const router = useRouter();
  const confirm = useConfirm();
  const { run, isBusy } = useAction();
  const { path, query } = router.location;
  const state = useAsync<IData>(async () => {
    const [categories, subCategories] = await Promise.all([configuration.listCategories(true), configuration.listSubCategories(undefined, true)]);
    return { categories, subCategories };
  }, [configuration]);
  const [edited, setEdited] = React.useState<ICategory | undefined>();
  const chosen = state.data?.categories.find(item => String(item.id) === query.category);

  const isOpenedHere = React.useRef(false);
  const move = (categories: ICategory[], index: number, by: 1 | -1): void => {
    const next = moveEntry(categories, index, by);
    run(async () => {
      for (const category of planOrder(next)) {
        await configuration.saveCategory(category, categories.find(item => item.id === category.id));
      }
    }, { success: strings.orderSaved }).then(state.reload, () => undefined);
  };
  const remove = async (category: ICategory): Promise<void> => {
    const isSure = await confirm({
      title: format(strings.categoryDeleteTitle, category.name), text: strings.categoryDeleteText, confirmText: sharedStrings.delete, isDanger: true
    });
    if (isSure) {
      await run(() => configuration.deleteCategory(category.id), { success: strings.categoryDeleted, onSuccess: state.reload });
    }
  };

  return (
    <AsyncView state={state}>
      {({ categories, subCategories }) => (
        <>
          <Section title={strings.categories} commands={(
            <PrimaryButton iconProps={{ iconName: 'Add' }} text={strings.addCategory} onClick={() => setEdited({
              id: 0, name: '', description: '', iconName: '', sortOrder: Math.max(0, ...categories.map(item => item.sortOrder)) + 10, isActive: true, agents: []
            })} />
          )}>
            <p className={styles.hint}>{strings.categoriesHint}</p>
            {categories.length === 0 ? <EmptyState text={strings.categoriesEmpty} icon="Tag" /> : (
              <ItemCards label={strings.categories}>
                {categories.map((item, index) => {
                  const count = subCategories.filter(entry => entry.categoryId === item.id).length;
                  const isChosen = chosen?.id === item.id;
                  return (
                    <ItemCard key={item.id} title={item.name} isOn={isChosen} picture={<Tile icon={categoryIcon(item)} />} state={<ActiveBadge isActive={item.isActive} />}
                      tags={item.description.split(',').map(word => word.trim()).filter(Boolean)}
                      menu={<RowMenu name={item.name} disabled={isBusy} items={[
                        { key: 'edit', text: strings.edit, iconProps: { iconName: 'Edit' }, onClick: () => setEdited(item) },
                        { key: 'up', text: strings.up, iconProps: { iconName: 'Up' }, disabled: index === 0, onClick: () => move(categories, index, -1) },
                        { key: 'down', text: strings.down, iconProps: { iconName: 'Down' }, disabled: index === categories.length - 1, onClick: () => move(categories, index, 1) },
                        { key: 'delete', text: sharedStrings.delete, iconProps: { iconName: 'Delete' }, onClick: () => {
                          remove(item).catch(() => undefined);
                        } }
                      ]} />}
                      foot={
                        <button type="button" aria-expanded={isChosen} aria-label={format(strings.subCategoriesShow, item.name)}
                          onClick={() => {
                            isOpenedHere.current = !isChosen;
                            router.navigate(path, { query: { ...query, category: isChosen ? undefined : String(item.id) }, replace: true });
                          }}>
                          {format(strings.subCategoryCount, count)}
                        </button>
                      } />
                  );
                })}
              </ItemCards>
            )}
          </Section>
          {chosen && <SubCategories key={chosen.id} category={chosen} items={subCategories.filter(item => item.categoryId === chosen.id)} takesFocus={isOpenedHere.current} onChanged={state.reload} />}
          {edited && (
            <NameDialog<ICategory> title={edited.id ? strings.editCategory : strings.addCategory} item={edited} activeLabel={strings.categoryActive}
              activeHint={strings.categoryActiveHint} hasKeywords
              onSave={(item, keywords) => configuration.saveCategory({ ...item, description: keywords }, edited.id ? edited : undefined)}
              onSaved={() => {
                setEdited(undefined);
                state.reload();
              }} successText={strings.categorySaved} onClose={isStale => {
                setEdited(undefined);
                if (isStale) {
                  state.reload();
                }
              }} />
          )}
        </>
      )}
    </AsyncView>
  );
};

const SubCategories: React.FC<{
  category: ICategory; items: ISubCategory[]; onChanged: () => void;
  /** Opened with a click: it stands below the cards and could be out of sight. */
  takesFocus: boolean;
}> = ({ category, items, onChanged, takesFocus }) => {
  const heading = React.useRef<HTMLHeadingElement>(null);
  const isAsked = React.useRef(takesFocus);
  React.useEffect(() => {
    if (isAsked.current) {
      heading.current?.focus();
    }
  }, []);
  const { configuration } = useServices();
  const confirm = useConfirm();
  const { run, isBusy } = useAction();
  const [edited, setEdited] = React.useState<ISubCategory | undefined>();
  const remove = async (item: ISubCategory): Promise<void> => {
    const isSure = await confirm({
      title: format(strings.subCategoryDeleteTitle, item.name), text: strings.subCategoryDeleteText, confirmText: sharedStrings.delete, isDanger: true
    });
    if (isSure) {
      await run(() => configuration.deleteSubCategory(item.id), { success: strings.subCategoryDeleted, onSuccess: onChanged });
    }
  };
  const title = format(strings.subCategoriesOf, category.name);
  return (
    <Section title={title} titleRef={heading} commands={(
      <DefaultButton iconProps={{ iconName: 'Add' }} text={strings.addSubCategory}
        onClick={() => setEdited({ id: 0, name: '', categoryId: category.id, isActive: true })} />
    )}>
      <DataTable<ISubCategory>
        label={title}
        items={items}
        getKey={item => item.id}
        empty={<EmptyState text={strings.subCategoriesEmpty} icon="Tag" />}
        columns={[
          { key: 'name', header: strings.categoryName, render: item => <span className={styles.name}>{item.name}</span> },
          { key: 'state', header: strings.state, render: item => <ActiveBadge isActive={item.isActive} /> },
          {
            key: 'actions', header: strings.actions, render: item => (
              <div className={styles.rowActions}>
                <IconButton iconProps={{ iconName: 'Edit' }} ariaLabel={format(strings.editItem, item.name)} onClick={() => setEdited(item)} />
                <IconButton iconProps={{ iconName: 'Delete' }} ariaLabel={format(strings.deleteItem, item.name)} disabled={isBusy} onClick={() => remove(item)} />
              </div>
            )
          }
        ]}
      />
      {edited && (
        <NameDialog<ISubCategory> title={edited.id ? strings.editSubCategory : strings.addSubCategory} item={edited} activeLabel={strings.subCategoryActive}
          onSave={item => configuration.saveSubCategory(item, edited.id ? edited : undefined)}
          onSaved={() => {
            setEdited(undefined);
            onChanged();
          }} successText={strings.subCategorySaved} onClose={isStale => {
            setEdited(undefined);
            if (isStale) {
              onChanged();
            }
          }} />
      )}
    </Section>
  );
};

/** Name and state of a category or sub-category. */
function NameDialog<T extends { name: string; isActive: boolean; description?: string }>(props: {
  title: string;
  item: T;
  activeLabel: string;
  activeHint?: string;
  hasKeywords?: boolean;
  successText: string;
  onSave: (item: T, keywords: string) => Promise<unknown>;
  onSaved: () => void;
  /** True after a conflict: the list behind the dialog is out of date. */
  onClose: (isStale: boolean) => void;
}): React.ReactElement {
  const { item } = props;
  const [name, setName] = React.useState(item.name);
  const [keywords, setKeywords] = React.useState(item.description ?? '');
  const [isActive, setIsActive] = React.useState(item.isActive);
  const [isChecked, setIsChecked] = React.useState(false);
  const [error, setError] = React.useState<AppError | undefined>();
  const { run, isBusy } = useAction();
  const close = (): void => props.onClose(error?.code === 'conflict');
  const save = async (): Promise<void> => {
    setIsChecked(true);
    if (!name.trim()) {
      return;
    }
    setError(undefined);
    await run(() => props.onSave({ ...item, name: name.trim(), isActive }, keywords.trim()), {
      success: props.successText,
      onSuccess: props.onSaved,
      onError: failure => {
        setError(failure);
        return true;
      }
    });
  };
  return (
    <Modal title={props.title} isOpen onClose={close} isBusy={isBusy} size="small" footer={(
      <>
        <PrimaryButton text={sharedStrings.save} disabled={isBusy} onClick={save} />
        <DefaultButton text={sharedStrings.cancel} disabled={isBusy} onClick={close} />
      </>
    )}>
      <ItemError error={error} />
      <TextInput label={strings.categoryName} isRequired value={name} onChange={setName} maxLength={MAX_NAME} disabled={isBusy}
        error={isChecked && !name.trim() ? sharedStrings.required : undefined} />
      {props.hasKeywords && (
        <TextInput label={strings.categoryKeywords} hint={strings.categoryKeywordsHint} isMultiline rows={2} maxLength={1000} value={keywords} onChange={setKeywords}
          disabled={isBusy} />
      )}
      <Switch label={props.activeLabel} hint={props.activeHint} checked={isActive} onChange={setIsActive} disabled={isBusy} />
    </Modal>
  );
}
