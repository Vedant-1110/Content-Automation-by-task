import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { FormProvider, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { saveTopics } from './api';
import {
  ChipGroup,
  Section,
  SubmitBar,
  TagInput,
} from './fields';
import {
  INTEREST_OPTIONS,
  TREND_SOURCE_OPTIONS,
  TREND_WINDOW_OPTIONS,
} from './options';
import {
  topicsDefaultValues,
  topicsSchema,
  type TopicsFormValues,
} from './schemas';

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
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = methods;

  useEffect(() => {
    if (defaultValues) {
      reset({
        ...topicsDefaultValues,
        ...defaultValues,
      });
    }
  }, [defaultValues, reset]);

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

        <SubmitBar
          isSubmitting={isSubmitting}
          submitLabel="Save topics"
          helperText="Your Trend Discovery and Content Studio feeds will update immediately."
        />
      </form>
    </FormProvider>
  );
}
