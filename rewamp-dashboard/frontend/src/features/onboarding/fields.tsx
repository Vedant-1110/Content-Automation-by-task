import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  Controller,
  useFormContext,
  type FieldError as RHFFieldError,
  type FieldValues,
  type Path,
} from 'react-hook-form';
import { Check, X } from 'lucide-react';
import type { SelectOption } from './options';

function getErrorByPath(
  errors: Record<string, unknown>,
  path: string,
): RHFFieldError | undefined {
  const parts = path.split('.');
  let current: unknown = errors;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  if (
    current &&
    typeof current === 'object' &&
    'message' in current &&
    typeof (current as RHFFieldError).message === 'string'
  ) {
    return current as RHFFieldError;
  }
  return undefined;
}

const inputBaseClass =
  'w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:border-teal-600 disabled:cursor-not-allowed disabled:bg-zinc-100 disabled:text-zinc-500';

const inputErrorClass = 'border-red-500 focus-visible:ring-red-500 focus-visible:border-red-500';

interface FieldErrorProps {
  id?: string;
  message?: string;
}

function FieldError({ id, message }: FieldErrorProps) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1.5 text-xs font-medium text-red-600">
      {message}
    </p>
  );
}

interface BaseFieldProps<T extends FieldValues> {
  name: Path<T>;
  label: string;
  hint?: string;
  required?: boolean;
}

interface TextFieldProps<T extends FieldValues> extends BaseFieldProps<T> {
  placeholder?: string;
  type?: 'text' | 'email' | 'url';
}

export function TextField<T extends FieldValues>({
  name,
  label,
  hint,
  required,
  placeholder,
  type = 'text',
}: TextFieldProps<T>) {
  const id = useId();
  const errorId = `${id}-error`;
  const {
    register,
    formState: { errors },
  } = useFormContext<T>();

  const error = getErrorByPath(errors as Record<string, unknown>, name);

  return (
    <div>
      <label
        htmlFor={id}
        className="block text-sm font-medium text-zinc-800"
      >
        {label}
        {required && <span className="ml-0.5 text-teal-700">*</span>}
      </label>
      {hint && <p className="mt-0.5 text-xs text-zinc-500">{hint}</p>}
      <input
        id={id}
        type={type}
        placeholder={placeholder}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? errorId : undefined}
        className={`mt-1.5 ${inputBaseClass} ${error ? inputErrorClass : ''}`}
        {...register(name)}
      />
      <FieldError id={errorId} message={error?.message} />
    </div>
  );
}

interface TextAreaProps<T extends FieldValues> extends BaseFieldProps<T> {
  placeholder?: string;
  rows?: number;
  maxLength?: number;
}

export function TextArea<T extends FieldValues>({
  name,
  label,
  hint,
  required,
  placeholder,
  rows = 3,
  maxLength,
}: TextAreaProps<T>) {
  const id = useId();
  const errorId = `${id}-error`;
  const {
    register,
    watch,
    formState: { errors },
  } = useFormContext<T>();

  const value = watch(name) as string | undefined;
  const charCount = typeof value === 'string' ? value.length : 0;
  const error = getErrorByPath(errors as Record<string, unknown>, name);

  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <label
          htmlFor={id}
          className="block text-sm font-medium text-zinc-800"
        >
          {label}
          {required && <span className="ml-0.5 text-teal-700">*</span>}
        </label>
        {maxLength !== undefined && (
          <span
            className={`text-xs tabular-nums ${
              charCount > maxLength ? 'font-medium text-red-600' : 'text-zinc-400'
            }`}
          >
            {charCount}/{maxLength}
          </span>
        )}
      </div>
      {hint && <p className="mt-0.5 text-xs text-zinc-500">{hint}</p>}
      <textarea
        id={id}
        rows={rows}
        placeholder={placeholder}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? errorId : undefined}
        className={`mt-1.5 resize-y ${inputBaseClass} ${error ? inputErrorClass : ''}`}
        {...register(name)}
      />
      <FieldError id={errorId} message={error?.message} />
    </div>
  );
}

interface SelectFieldProps<T extends FieldValues> extends BaseFieldProps<T> {
  options: SelectOption[];
}

export function SelectField<T extends FieldValues>({
  name,
  label,
  hint,
  required,
  options,
}: SelectFieldProps<T>) {
  const id = useId();
  const errorId = `${id}-error`;
  const {
    register,
    formState: { errors },
  } = useFormContext<T>();

  const error = getErrorByPath(errors as Record<string, unknown>, name);

  return (
    <div>
      <label
        htmlFor={id}
        className="block text-sm font-medium text-zinc-800"
      >
        {label}
        {required && <span className="ml-0.5 text-teal-700">*</span>}
      </label>
      {hint && <p className="mt-0.5 text-xs text-zinc-500">{hint}</p>}
      <select
        id={id}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? errorId : undefined}
        className={`mt-1.5 ${inputBaseClass} ${error ? inputErrorClass : ''}`}
        {...register(name)}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <FieldError id={errorId} message={error?.message} />
    </div>
  );
}

interface ChipGroupProps<T extends FieldValues> extends BaseFieldProps<T> {
  options: SelectOption[];
  multiple?: boolean;
  max?: number;
}

export function ChipGroup<T extends FieldValues>({
  name,
  label,
  hint,
  required,
  options,
  multiple = true,
  max,
}: ChipGroupProps<T>) {
  const id = useId();
  const errorId = `${id}-error`;
  const {
    control,
    formState: { errors },
  } = useFormContext<T>();

  const error = getErrorByPath(errors as Record<string, unknown>, name);

  return (
    <fieldset aria-describedby={error ? errorId : undefined}>
      <Controller
        name={name}
        control={control}
        render={({ field }) => {
          const selectedValues: string[] = multiple
            ? Array.isArray(field.value)
              ? field.value
              : []
            : typeof field.value === 'string' && field.value
              ? [field.value]
              : [];

          const atMax =
            multiple && max !== undefined && selectedValues.length >= max;

          const toggleValue = (val: string) => {
            if (multiple) {
              if (max === 1) {
                field.onChange([val]);
                return;
              }
              const exists = selectedValues.includes(val);
              if (exists) {
                field.onChange(selectedValues.filter((v) => v !== val));
              } else if (!atMax) {
                field.onChange([...selectedValues, val]);
              }
            } else {
              field.onChange(val);
            }
          };

          return (
            <div>
              <legend className="text-sm font-medium text-zinc-800">
                {label}
                {required && <span className="ml-0.5 text-teal-700">*</span>}
                {multiple && max !== undefined && (
                  <span className="ml-1.5 text-xs font-normal text-zinc-500">
                    ({selectedValues.length}/{max} selected)
                  </span>
                )}
              </legend>
              {hint && <p className="mt-0.5 text-xs text-zinc-500">{hint}</p>}

              <div className="mt-2.5 flex flex-wrap gap-2">
                {options.map((opt) => {
                  const isSelected = selectedValues.includes(opt.value);
                  const isDisabled = !isSelected && atMax;

                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={isSelected}
                      disabled={isDisabled}
                      onClick={() => toggleValue(opt.value)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 ${
                        isSelected
                          ? 'border-teal-600 bg-teal-50 text-teal-800 shadow-2xs'
                          : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-400 hover:bg-zinc-50'
                      } ${isDisabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'}`}
                    >
                      {isSelected && (
                        <Check className="h-3.5 w-3.5 text-teal-600" aria-hidden="true" />
                      )}
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        }}
      />
      <FieldError id={errorId} message={error?.message} />
    </fieldset>
  );
}

interface ToggleProps<T extends FieldValues> {
  name: Path<T>;
  label: string;
  description?: string;
}

export function Toggle<T extends FieldValues>({
  name,
  label,
  description,
}: ToggleProps<T>) {
  const id = useId();
  const descId = `${id}-desc`;
  const { control } = useFormContext<T>();

  return (
    <Controller
      name={name}
      control={control}
      render={({ field }) => {
        const checked = Boolean(field.value);
        return (
          <div
            className={`flex items-start justify-between gap-4 rounded-xl border px-4 py-3.5 transition-colors ${
              checked
                ? 'border-teal-200 bg-teal-50/40'
                : 'border-zinc-200 bg-white hover:border-zinc-300'
            }`}
          >
            <div className="min-w-0">
              <label
                htmlFor={id}
                className="block cursor-pointer text-sm font-medium text-zinc-800"
              >
                {label}
              </label>
              {description && (
                <p id={descId} className="mt-0.5 text-xs text-zinc-500">
                  {description}
                </p>
              )}
            </div>
            <button
              id={id}
              type="button"
              role="switch"
              aria-checked={checked}
              aria-describedby={description ? descId : undefined}
              onClick={() => field.onChange(!checked)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 ${
                checked ? 'bg-teal-600' : 'bg-zinc-300'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                  checked ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        );
      }}
    />
  );
}

interface RangeFieldProps<T extends FieldValues> extends BaseFieldProps<T> {
  min: number;
  max: number;
  step?: number;
  unit?: string;
}

export function RangeField<T extends FieldValues>({
  name,
  label,
  hint,
  min,
  max,
  step = 1,
  unit = '',
}: RangeFieldProps<T>) {
  const id = useId();
  const errorId = `${id}-error`;
  const {
    control,
    formState: { errors },
  } = useFormContext<T>();

  const error = getErrorByPath(errors as Record<string, unknown>, name);

  return (
    <Controller
      name={name}
      control={control}
      render={({ field }) => {
        const val = typeof field.value === 'number' ? field.value : min;
        return (
          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={id}
                className="block text-sm font-medium text-zinc-800"
              >
                {label}
              </label>
              <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-zinc-800">
                {val}
                {unit}
              </span>
            </div>
            {hint && <p className="mt-0.5 text-xs text-zinc-500">{hint}</p>}
            <input
              id={id}
              type="range"
              min={min}
              max={max}
              step={step}
              value={val}
              onChange={(e) => field.onChange(Number(e.target.value))}
              aria-describedby={error ? errorId : undefined}
              className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-lg bg-zinc-200 accent-teal-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
            />
            <div className="mt-1 flex justify-between text-[11px] text-zinc-400 tabular-nums">
              <span>
                {min}
                {unit}
              </span>
              <span>
                {max}
                {unit}
              </span>
            </div>
            <FieldError id={errorId} message={error?.message} />
          </div>
        );
      }}
    />
  );
}

interface TagInputProps<T extends FieldValues> extends BaseFieldProps<T> {
  placeholder?: string;
}

export function TagInput<T extends FieldValues>({
  name,
  label,
  hint,
  required,
  placeholder = 'Type and press Enter',
}: TagInputProps<T>) {
  const id = useId();
  const errorId = `${id}-error`;
  const [draft, setDraft] = useState('');
  const {
    control,
    formState: { errors },
  } = useFormContext<T>();

  const error = getErrorByPath(errors as Record<string, unknown>, name);

  return (
    <div>
      <label
        htmlFor={id}
        className="block text-sm font-medium text-zinc-800"
      >
        {label}
        {required && <span className="ml-0.5 text-teal-700">*</span>}
      </label>
      {hint && <p className="mt-0.5 text-xs text-zinc-500">{hint}</p>}

      <Controller
        name={name}
        control={control}
        render={({ field }) => {
          const tags: string[] = Array.isArray(field.value) ? field.value : [];

          const addTag = (raw: string) => {
            const cleaned = raw.trim().replace(/,+$/, '').trim();
            if (!cleaned) return;
            if (!tags.includes(cleaned)) {
              field.onChange([...tags, cleaned]);
            }
            setDraft('');
          };

          const removeTag = (index: number) => {
            field.onChange(tags.filter((_, i) => i !== index));
          };

          const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              addTag(draft);
            } else if (e.key === 'Backspace' && draft === '' && tags.length > 0) {
              e.preventDefault();
              removeTag(tags.length - 1);
            }
          };

          return (
            <div
              className={`mt-1.5 flex min-h-[42px] flex-wrap items-center gap-1.5 rounded-lg border bg-white px-2.5 py-1.5 focus-within:ring-2 focus-within:ring-teal-600 focus-within:border-teal-600 ${
                error ? 'border-red-500' : 'border-zinc-300'
              }`}
            >
              {tags.map((tag, index) => (
                <span
                  key={`${tag}-${index}`}
                  className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-1 text-xs font-medium text-zinc-800"
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => removeTag(index)}
                    aria-label={`Remove ${tag}`}
                    className="rounded p-0.5 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
              <input
                id={id}
                type="text"
                value={draft}
                placeholder={tags.length === 0 ? placeholder : 'Add another…'}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleKeyDown}
                onBlur={() => {
                  if (draft.trim()) addTag(draft);
                }}
                aria-invalid={error ? 'true' : undefined}
                aria-describedby={error ? errorId : undefined}
                className="min-w-[140px] flex-1 bg-transparent py-0.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
              />
            </div>
          );
        }}
      />
      <FieldError id={errorId} message={error?.message} />
    </div>
  );
}

interface SectionProps {
  id?: string;
  step?: number;
  title: string;
  hint?: string;
  children: ReactNode;
}

export function Section({ id, step, title, hint, children }: SectionProps) {
  return (
    <section
      id={id}
      className="scroll-mt-24 rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs sm:p-7"
    >
      <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:gap-8">
        <div className="md:col-span-4">
          {step !== undefined && (
            <span className="inline-flex items-center rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-teal-700">
              {String(step).padStart(2, '0')}
            </span>
          )}
          <h2 className="mt-1.5 text-base font-semibold text-zinc-900">
            {title}
          </h2>
          {hint && (
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-500">
              {hint}
            </p>
          )}
        </div>
        <div className="space-y-5 md:col-span-8">{children}</div>
      </div>
    </section>
  );
}

interface SubmitBarProps {
  isSubmitting: boolean;
  submitLabel?: string;
  helperText?: string;
}

export function SubmitBar({
  isSubmitting,
  submitLabel = 'Save changes',
  helperText,
}: SubmitBarProps) {
  return (
    <div className="sticky bottom-4 z-10 mt-6 rounded-2xl border border-zinc-200 bg-white/95 px-5 py-4 shadow-md backdrop-blur-sm">
      <div className="flex flex-col-reverse items-stretch justify-between gap-3 sm:flex-row sm:items-center">
        <p className="text-xs text-zinc-500">
          {helperText ?? 'You can update these settings anytime.'}
        </p>
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? 'Saving…' : submitLabel}
        </button>
      </div>
    </div>
  );
}
