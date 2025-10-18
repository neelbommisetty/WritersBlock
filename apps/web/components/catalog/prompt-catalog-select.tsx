import type { ReactNode } from 'react';

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '../ui/select';

import type { CatalogGroup, CatalogOption } from './catalog-utils';

export interface PromptCatalogSelectProps {
  readonly id: string;
  readonly label?: string;
  readonly ariaLabel?: string;
  readonly placeholder: string;
  readonly value: string | undefined;
  readonly onValueChange: (value: string) => void;
  readonly disabled?: boolean;
  readonly groups?: readonly CatalogGroup[];
  readonly options?: readonly CatalogOption[];
  readonly includeAllOption?: CatalogOption;
  readonly helperText?: ReactNode;
  readonly className?: string;
}

const hasGroups = (
  groups: readonly CatalogGroup[] | undefined,
): groups is readonly CatalogGroup[] => Boolean(groups && groups.length > 0);

const resolveWrapperClassName = (className: string | undefined) =>
  ['space-y-2', className].filter(Boolean).join(' ');

export const PromptCatalogSelect = ({
  id,
  label,
  ariaLabel,
  placeholder,
  value,
  onValueChange,
  disabled = false,
  groups,
  options,
  includeAllOption,
  helperText,
  className,
}: PromptCatalogSelectProps) => {
  return (
    <div className={resolveWrapperClassName(className)}>
      {label ? (
        <label className="text-sm font-medium text-foreground" htmlFor={id}>
          {label}
        </label>
      ) : null}

      <Select value={value ?? undefined} onValueChange={onValueChange} disabled={disabled}>
        <SelectTrigger id={id} aria-label={ariaLabel}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {includeAllOption ? (
            <SelectItem value={includeAllOption.id}>{includeAllOption.label}</SelectItem>
          ) : null}

          {hasGroups(groups)
            ? groups.map((group) => (
                <SelectGroup key={group.id}>
                  <SelectLabel>{group.label}</SelectLabel>
                  {group.options.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))
            : (options ?? []).map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {option.label}
                </SelectItem>
              ))}
        </SelectContent>
      </Select>

      {typeof helperText === 'string' && helperText.length > 0 ? (
        <p className="text-xs text-foreground/70">{helperText}</p>
      ) : helperText ? (
        helperText
      ) : null}
    </div>
  );
};

export type { CatalogGroup, CatalogOption } from './catalog-utils';
