import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2 } from 'lucide-react';
import { FormProvider, useFieldArray, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { saveTopics } from './api';
import {
  ChipGroup,
  Section,
  SelectField,
  SubmitBar,
  TagInput,
  TextArea,
  TextField,
} from './fields';
import {
  FORMAT_OPTIONS,
  INTEREST_OPTIONS,
  PLATFORM_OPTIONS,
  PRIORITY_OPTIONS,
  TREND_SOURCE_OPTIONS,
  TREND_WINDOW_OPTIONS,
} from './options';
import {
  createEmptyTopicPlan,
  topicsDefaultValues,
  topicsSchema,
  type TopicsFormValues,
} from './schemas';

const MAX_TOPIC_PLANS = 10;

export interface TopicsFormProps {
  defaultValues?: Partial<TopicsFormValues>;
  onSubmit?: (values: TopicsFormValues) => Promise<void> | void;
  onSaved?: (values: TopicsFormValues) => void;
}

export function TopicsForm({
  defaultValues,
  onSubmit,
  onSaved,
}: TopicsFormProps) {
  const methods = useForm<TopicsFormValues>({
    resolver: zodResolver(topicsSchema),
    defaultValues: {
      ...topicsDefaultValues,
      ...defaultValues,
    },
    mode: 'onSubmit',
  });

  const {
    control,
    handleSubmit,
    reset,
    formState: { isSubmitting, errors },
  } = methods;

  useEffect(() => {
    if (defaultValues) {
      reset({
        ...topicsDefaultValues,
        ...defaultValues,
      });
    }
  }, [defaultValues, reset]);

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'topicPlans',
  });

  const handleFormSubmit = async (values: TopicsFormValues) => {
    try {
      if (onSubmit) {
        await onSubmit(values);
      } else {
        const saved = await saveTopics(values);
        console.log('TopicsForm saved to PostgreSQL:', saved);
      }

      toast.success('Topics saved');
      onSaved?.(values);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to save topics',
      );
    }
  };

  return (
    <FormProvider {...methods}>
      <form
        noValidate
        onSubmit={handleSubmit(handleFormSubmit)}
        className="space-y-6"
      >
        <Section
          id="topics-interests"
          step={1}
          title="Your interests"
          hint="Used by Trend Discovery to surface relevant stories and angles."
        >
          <ChipGroup<TopicsFormValues>
            name="interests"
            label="Interests"
            required
            hint="Select at least 1 topic area."
            options={INTEREST_OPTIONS}
            multiple
          />

          <TagInput<TopicsFormValues>
            name="customTopics"
            label="Custom topics"
            hint="Add niche subjects not listed above (press Enter or comma)."
            placeholder="e.g. local coffee shops, indie games"
          />
        </Section>

        <Section
          id="topics-trends"
          step={2}
          title="Trend research"
          hint="Configure where and how Trend Discovery monitors conversations."
        >
          <ChipGroup<TopicsFormValues>
            name="trendSources"
            label="Trend sources"
            required
            hint="Select at least 1 source to monitor."
            options={TREND_SOURCE_OPTIONS}
            multiple
          />

          <ChipGroup<TopicsFormValues>
            name="trendWindow"
            label="Trend window"
            options={TREND_WINDOW_OPTIONS}
            multiple={false}
          />

          <TagInput<TopicsFormValues>
            name="keywordsToTrack"
            label="Keywords to track"
            placeholder="e.g. AI agents, creator economy"
          />

          <TagInput<TopicsFormValues>
            name="topicsToAvoid"
            label="Topics to avoid"
            placeholder="e.g. crypto, politics"
          />
        </Section>

        <Section
          id="topics-plans"
          step={3}
          title="Content you want to create"
          hint="Queue up to 10 specific topic ideas for Content Studio and Video Creation."
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-zinc-500">
              {fields.length} of {MAX_TOPIC_PLANS} topic plans added
            </p>
            <button
              type="button"
              disabled={fields.length >= MAX_TOPIC_PLANS}
              onClick={() => append(createEmptyTopicPlan())}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5 text-teal-600" aria-hidden="true" />
              Add a topic
            </button>
          </div>

          {errors.topicPlans?.message && (
            <p role="alert" className="text-xs font-medium text-red-600">
              {errors.topicPlans.message}
            </p>
          )}

          {fields.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-5 py-8 text-center">
              <p className="text-sm font-medium text-zinc-700">
                No topic plans yet
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Click &ldquo;Add a topic&rdquo; to outline your first content idea, or save your interests as-is.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {fields.map((field, index) => (
                <div
                  key={field.id}
                  className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 sm:p-5"
                >
                  <div className="mb-4 flex items-center justify-between gap-2 border-b border-zinc-200 pb-3">
                    <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                      Topic {index + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => remove(index)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-zinc-600 transition-colors hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Remove
                    </button>
                  </div>

                  <div className="space-y-4">
                    <TextField<TopicsFormValues>
                      name={`topicPlans.${index}.title`}
                      label="Topic title"
                      required
                      placeholder="e.g. 5 AI workflows that save 4 hours a week"
                    />

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <SelectField<TopicsFormValues>
                        name={`topicPlans.${index}.platform`}
                        label="Platform"
                        options={PLATFORM_OPTIONS}
                      />
                      <SelectField<TopicsFormValues>
                        name={`topicPlans.${index}.format`}
                        label="Format"
                        options={FORMAT_OPTIONS}
                      />
                    </div>

                    <ChipGroup<TopicsFormValues>
                      name={`topicPlans.${index}.priority`}
                      label="Priority"
                      options={PRIORITY_OPTIONS}
                      multiple={false}
                    />

                    <TextArea<TopicsFormValues>
                      name={`topicPlans.${index}.notes`}
                      label="Angle or notes"
                      maxLength={200}
                      rows={2}
                      placeholder="Key hook, takeaway, or reference link…"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>

        <SubmitBar
          isSubmitting={isSubmitting}
          submitLabel="Save topics"
          helperText="Your Trend Discovery and Content Studio feeds will update immediately."
        />
      </form>
    </FormProvider>
  );
}
