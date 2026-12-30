import * as React from 'react';
import { type IAsyncState, SelectInput, useAsync } from '../../components';
import type { ICategory, ISubCategory } from '../../domain';
import { ticketDetailStrings as strings } from '../../loc';
import { useServices } from '../../shell/context';

export interface IClassificationChoices {
  categories: ICategory[];
  subCategories: ISubCategory[];
}

/** Active categories and sub-categories. */
export function useClassificationChoices(): IAsyncState<IClassificationChoices> {
  const services = useServices();
  return useAsync(async () => {
    const [categories, subCategories] = await Promise.all([
      services.configuration.listCategories(), services.configuration.listSubCategories()
    ]);
    return { categories: [...categories].sort((a, b) => a.sortOrder - b.sortOrder), subCategories };
  }, [services]);
}

export function subCategoriesOf(choices: IClassificationChoices | undefined, categoryId: number | undefined): ISubCategory[] {
  return (choices?.subCategories ?? []).filter(item => item.categoryId === categoryId);
}

export interface ICategoryChoice {
  categoryId?: number;
  subCategoryId?: number;
}

/** Names the missing part, by the same names as the rules. A category without sub-categories needs none. */
export function missingPart(choice: ICategoryChoice, choices: IClassificationChoices | undefined): 'categoryRequired' | 'subCategoryRequired' | undefined {
  if (!choice.categoryId) {
    return 'categoryRequired';
  }
  return !choice.subCategoryId && subCategoriesOf(choices, choice.categoryId).length > 0 ? 'subCategoryRequired' : undefined;
}

/** Category and the sub-categories that belong to it. */
export const CategoryFields: React.FC<{
  value: ICategoryChoice;
  onChange: (value: ICategoryChoice) => void;
  choices: IClassificationChoices | undefined;
  isRequired?: boolean;
  errors?: { category?: string; subCategory?: string };
  disabled?: boolean;
}> = ({ value, onChange, choices, isRequired, errors, disabled }) => {
  const subCategories = subCategoriesOf(choices, value.categoryId);
  return (
    <>
      <SelectInput<number> label={strings.classifyCategory} isRequired={isRequired} placeholder={strings.classifyChoose} value={value.categoryId}
        error={errors?.category} disabled={disabled || !choices}
        options={(choices?.categories ?? []).map(item => ({ key: item.id, text: item.name }))}
        onChange={categoryId => onChange(categoryId === value.categoryId ? value : { categoryId })} />
      <SelectInput<number> label={strings.classifySubCategory} isRequired={isRequired && subCategories.length > 0}
        placeholder={!value.categoryId ? strings.classifySubFirst : subCategories.length === 0 ? strings.classifyNoSubCategory : strings.classifyChoose}
        value={value.subCategoryId} error={errors?.subCategory} disabled={disabled || subCategories.length === 0}
        options={subCategories.map(item => ({ key: item.id, text: item.name }))}
        onChange={subCategoryId => onChange({ ...value, subCategoryId })} />
    </>
  );
};
