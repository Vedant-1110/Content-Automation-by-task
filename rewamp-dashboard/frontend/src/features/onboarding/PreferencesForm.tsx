import { useEffect, useRef } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { FormProvider, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { savePreferences } from './api';
import {
  Section,
  SelectField,
  SubmitBar,
  TextField,
  Toggle,
} from './fields';
import {
  CONTENT_LANGUAGE_OPTIONS,
  COUNTRY_OPTIONS,
  SCRIPT_DURATION_OPTIONS,
  SCRIPT_FORMAT_OPTIONS,
  SCRIPT_TONE_OPTIONS,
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
  isExistingUser?: boolean;
  onSubmit?: (values: PreferencesFormValues) => Promise<void> | void;
  onSaved?: (values: PreferencesFormValues) => void;
}

export function PreferencesForm({
  defaultValues,
  isExistingUser = false,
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
    register,
    reset,
    setValue,
    watch,
    formState: { isSubmitting, errors },
  } = methods;

  const selectedCountry = watch('country');
  const selectedLanguages = watch('contentLanguages');
  const selectedLanguage = selectedLanguages?.[0] || 'English';
  const selectedDuration = watch('scriptDurationSec') ?? 60;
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
          id="pref-script"
          step={3}
          title="Script preferences"
          hint="Set your default script settings and signature tagline for newly created scripts."
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="script-duration"
                className="block text-sm font-medium text-zinc-900"
              >
                Duration
              </label>
              <select
                id="script-duration"
                value={selectedDuration}
                onChange={(e) =>
                  setValue('scriptDurationSec', Number(e.target.value), {
                    shouldDirty: true,
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {SCRIPT_DURATION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="script-language"
                className="block text-sm font-medium text-zinc-900"
              >
                Language
              </label>
              <select
                id="script-language"
                value={selectedLanguage}
                onChange={(e) =>
                  setValue('contentLanguages', [e.target.value], {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {CONTENT_LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <SelectField<PreferencesFormValues>
              name="scriptTone"
              label="Tone"
              options={SCRIPT_TONE_OPTIONS}
            />

            <SelectField<PreferencesFormValues>
              name="scriptFormat"
              label="Script Format"
              options={SCRIPT_FORMAT_OPTIONS}
            />
          </div>

          <div>
            <label
              htmlFor="signature-tagline"
              className="block text-sm font-medium text-zinc-900"
            >
              Your Signature Tagline (Optional)
            </label>
            <p className="mt-0.5 text-xs text-zinc-500">
              Enter the signature line, catchphrase or tagline you regularly use in your videos.
            </p>
            <textarea
              id="signature-tagline"
              rows={2}
              placeholder="e.g. Stay curious, keep learning, and keep growing!"
              {...register('signatureTagline')}
              className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            {errors.signatureTagline && (
              <p className="mt-1 text-xs text-rose-600">
                {errors.signatureTagline.message}
              </p>
            )}
          </div>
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
          submitLabel={isExistingUser ? 'Save Preferences' : 'Complete Setup'}
          helperText="Saves your profile, niche brief, script preferences, and notification settings."
        />
      </form>
    </FormProvider>
  );
}
