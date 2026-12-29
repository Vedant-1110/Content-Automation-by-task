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
  TextField,
  Toggle,
} from './fields';
import {
  CONTENT_LANGUAGE_OPTIONS,
  COUNTRY_OPTIONS,
  getDefaultTimezoneForCountry,
} from './options';
import { NicheBriefPage } from '../niche-brief/NicheBriefPage';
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
          hint="Basic profile details used to personalise your workspace."
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField<PreferencesFormValues>
              name="fullName"
              label="Full name"
              required
              placeholder="e.g. Maya Patel"
            />
            <SelectField<PreferencesFormValues>
              name="country"
              label="Country"
              options={COUNTRY_OPTIONS}
            />
          </div>

          <ChipGroup<PreferencesFormValues>
            name="contentLanguages"
            label="Content Language"
            required
            hint="Select your preferred content language."
            options={CONTENT_LANGUAGE_OPTIONS}
            multiple={false}
          />
        </Section>

        <Section
          id="pref-niche"
          step={2}
          title="Niche brief"
          hint="Required: define your active niche, audience, and weighted content pillars."
        >
          <NicheBriefPage />
        </Section>

        <Section
          id="pref-notifications"
          step={3}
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
