import { useEffect, useRef } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { FormProvider, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { savePreferences } from './api';
import {
  ChipGroup,
  Section,
  SelectField,
  SubmitBar,
  TextArea,
  TextField,
  Toggle,
} from './fields';
import {
  ACCOUNT_TYPE_OPTIONS,
  AUDIENCE_AGE_OPTIONS,
  AUDIENCE_LOCATION_OPTIONS,
  BRAND_VOICE_OPTIONS,
  CONTENT_LANGUAGE_OPTIONS,
  COUNTRY_OPTIONS,
  FORMAT_OPTIONS,
  getDefaultTimezoneForCountry,
  GOAL_OPTIONS,
  INDUSTRY_OPTIONS,
  PLATFORM_OPTIONS,
  POSTING_FREQUENCY_OPTIONS,
  POSTING_TIME_OPTIONS,
  TIMEZONE_OPTIONS,
  VIDEO_LENGTH_OPTIONS,
} from './options';
import {
  preferencesDefaultValues,
  preferencesSchema,
  type PreferencesFormValues,
} from './schemas';

export interface PreferencesFormProps {
  defaultValues?: Partial<PreferencesFormValues>;
  onSubmit?: (values: PreferencesFormValues) => Promise<void> | void;
  onSaved?: (values: PreferencesFormValues) => void;
}

export function PreferencesForm({
  defaultValues,
  onSubmit,
  onSaved,
}: PreferencesFormProps) {
  const methods = useForm<PreferencesFormValues>({
    resolver: zodResolver(preferencesSchema),
    defaultValues: {
      ...preferencesDefaultValues,
      ...defaultValues,
    },
    mode: 'onSubmit',
  });

  const {
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { isSubmitting },
  } = methods;

  const selectedCountry = watch('country');
  const prevCountryRef = useRef(selectedCountry);

  useEffect(() => {
    if (defaultValues) {
      const merged = {
        ...preferencesDefaultValues,
        ...defaultValues,
      };
      prevCountryRef.current = merged.country;
      reset(merged);
    }
  }, [defaultValues, reset]);

  useEffect(() => {
    if (prevCountryRef.current !== selectedCountry) {
      prevCountryRef.current = selectedCountry;
      setValue('timezone', getDefaultTimezoneForCountry(selectedCountry), {
        shouldDirty: true,
      });
    }
  }, [selectedCountry, setValue]);

  const handleFormSubmit = async (values: PreferencesFormValues) => {
    try {
      if (onSubmit) {
        await onSubmit(values);
      } else {
        const saved = await savePreferences(values);
        console.log('PreferencesForm saved to PostgreSQL:', saved);
      }

      toast.success('Preferences saved');
      onSaved?.(values);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to save preferences',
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
          id="pref-about"
          step={1}
          title="About you"
          hint="Basic profile details used to personalise your workspace and AI tone."
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField<PreferencesFormValues>
              name="fullName"
              label="Full name"
              required
              placeholder="e.g. Maya Patel"
            />
            <SelectField<PreferencesFormValues>
              name="accountType"
              label="Account type"
              options={ACCOUNT_TYPE_OPTIONS}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectField<PreferencesFormValues>
              name="country"
              label="Country"
              options={COUNTRY_OPTIONS}
            />
            <SelectField<PreferencesFormValues>
              name="timezone"
              label="Timezone"
              options={TIMEZONE_OPTIONS}
            />
          </div>

          <ChipGroup<PreferencesFormValues>
            name="contentLanguages"
            label="Content languages"
            hint="Select all languages you publish content in."
            options={CONTENT_LANGUAGE_OPTIONS}
            multiple
          />

          <TextArea<PreferencesFormValues>
            name="shortBio"
            label="Short bio"
            maxLength={300}
            rows={3}
            placeholder="Tell the AI a little about who you are and what you do."
          />
        </Section>

        <Section
          id="pref-brand"
          step={2}
          title="Brand and audience"
          hint="Helps Content Studio tailor hooks, framing, and CTAs."
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField<PreferencesFormValues>
              name="brandName"
              label="Brand name"
              placeholder="Optional — leave blank if personal"
            />
            <TextField<PreferencesFormValues>
              name="mainNiche"
              label="Main niche"
              required
              placeholder="e.g. B2B SaaS marketing, home cooking"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectField<PreferencesFormValues>
              name="industry"
              label="Industry"
              options={INDUSTRY_OPTIONS}
            />
            <SelectField<PreferencesFormValues>
              name="audienceLocation"
              label="Audience location"
              options={AUDIENCE_LOCATION_OPTIONS}
            />
          </div>

          <ChipGroup<PreferencesFormValues>
            name="brandVoice"
            label="Brand voice"
            hint="Pick the tones that best match how your brand sounds."
            options={BRAND_VOICE_OPTIONS}
            multiple
            max={3}
          />

          <ChipGroup<PreferencesFormValues>
            name="audienceAgeRanges"
            label="Audience age ranges"
            options={AUDIENCE_AGE_OPTIONS}
            multiple
          />

          <TextArea<PreferencesFormValues>
            name="audienceDescription"
            label="Audience description"
            maxLength={300}
            rows={3}
            placeholder="Who are you trying to reach, and what problems do they care about?"
          />

          <ChipGroup<PreferencesFormValues>
            name="goals"
            label="Goals"
            options={GOAL_OPTIONS}
            multiple
          />
        </Section>

        <Section
          id="pref-platforms"
          step={3}
          title="Platforms and schedule"
          hint="Configure where Publishing schedules posts and which formats to prioritise."
        >
          <ChipGroup<PreferencesFormValues>
            name="platforms"
            label="Platforms"
            options={PLATFORM_OPTIONS}
            multiple
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectField<PreferencesFormValues>
              name="postingFrequency"
              label="Posting frequency"
              options={POSTING_FREQUENCY_OPTIONS}
            />
            <SelectField<PreferencesFormValues>
              name="preferredVideoLength"
              label="Preferred video length"
              options={VIDEO_LENGTH_OPTIONS}
            />
          </div>

          <ChipGroup<PreferencesFormValues>
            name="bestPostingTimes"
            label="Best posting times"
            options={POSTING_TIME_OPTIONS}
            multiple
          />

          <ChipGroup<PreferencesFormValues>
            name="preferredFormats"
            label="Preferred formats"
            options={FORMAT_OPTIONS}
            multiple
          />
        </Section>

        <Section
          id="pref-notifications"
          step={4}
          title="Notifications"
          hint="Choose how you want to hear about trends, publishing updates, and performance."
        >
          <div className="space-y-3">
            <Toggle<PreferencesFormValues>
              name="emailAlerts"
              label="Email alerts"
              description="Receive publishing and account alerts by email."
            />
            <Toggle<PreferencesFormValues>
              name="inAppAlerts"
              label="In-app alerts"
              description="Show real-time notifications inside the workspace."
            />
            <Toggle<PreferencesFormValues>
              name="weeklyDigest"
              label="Weekly digest"
              description="Get a weekly summary of top-performing posts and trend opportunities."
            />
          </div>
        </Section>

        <SubmitBar
          isSubmitting={isSubmitting}
          submitLabel="Save and continue"
          helperText="Saves your profile and moves to topic preferences."
        />
      </form>
    </FormProvider>
  );
}
