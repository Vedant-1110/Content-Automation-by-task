import { useEffect, useRef } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { FormProvider, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { savePreferences } from './api';
import {
  ChipGroup,
  RangeField,
  Section,
  SelectField,
  SubmitBar,
  TagInput,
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
  EMOJI_USAGE_OPTIONS,
  FORMAT_OPTIONS,
  getCountryCurrencyCode,
  getDefaultTimezoneForCountry,
  getMonthlyBudgetOptions,
  GOAL_OPTIONS,
  INDUSTRY_OPTIONS,
  PLATFORM_OPTIONS,
  POSTING_FREQUENCY_OPTIONS,
  POSTING_TIME_OPTIONS,
  REPLY_TONE_OPTIONS,
  SMART_INBOX_MODE_OPTIONS,
  SUBTITLE_STYLE_OPTIONS,
  TEAM_SIZE_OPTIONS,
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
  const monthlyBudgetOptions = getMonthlyBudgetOptions(selectedCountry);
  const currencyCode = getCountryCurrencyCode(selectedCountry);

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
          hint="Helps Content Studio and Video Creation tailor hooks, framing, and CTAs."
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
          id="pref-ai"
          step={4}
          title="AI and automation"
          hint="Control how creative Content Studio is and how Smart Inbox handles replies."
        >
          <RangeField<PreferencesFormValues>
            name="creativity"
            label="Creativity level"
            hint="Lower keeps copy predictable and on-template; higher explores bolder angles."
            min={0}
            max={100}
            unit="%"
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <ChipGroup<PreferencesFormValues>
              name="emojiUsage"
              label="Emoji usage"
              options={EMOJI_USAGE_OPTIONS}
              multiple={false}
            />
            <RangeField<PreferencesFormValues>
              name="hashtagsPerPost"
              label="Hashtags per post"
              min={0}
              max={30}
            />
          </div>

          <SelectField<PreferencesFormValues>
            name="subtitleStyle"
            label="Subtitle style"
            options={SUBTITLE_STYLE_OPTIONS}
          />

          <Toggle<PreferencesFormValues>
            name="approveBeforePublishing"
            label="Approve posts before publishing"
            description="Require manual sign-off before any scheduled post goes live."
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectField<PreferencesFormValues>
              name="smartInboxReplyMode"
              label="Smart Inbox reply mode"
              options={SMART_INBOX_MODE_OPTIONS}
            />
            <SelectField<PreferencesFormValues>
              name="replyTone"
              label="Reply tone"
              options={REPLY_TONE_OPTIONS}
            />
          </div>
        </Section>

        <Section
          id="pref-budget"
          step={5}
          title="Budget and team"
          hint="Optional context for Analytics recommendations and collaboration."
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectField<PreferencesFormValues>
              name="monthlyBudget"
              label="Monthly budget range"
              hint={`Shown in ${currencyCode} based on your selected country.`}
              options={monthlyBudgetOptions}
            />
            <SelectField<PreferencesFormValues>
              name="teamSize"
              label="Team size"
              options={TEAM_SIZE_OPTIONS}
            />
          </div>

          <Toggle<PreferencesFormValues>
            name="openToPaidPromotion"
            label="Open to paid promotion"
            description="Include boosted post and ad-spend suggestions in Analytics."
          />

          <TagInput<PreferencesFormValues>
            name="toolsUsedToday"
            label="Tools used today"
            hint="Press Enter or comma to add a tool (e.g. Canva, Notion, CapCut)."
            placeholder="Add a tool and press Enter"
          />
        </Section>

        <Section
          id="pref-notifications"
          step={6}
          title="Notifications"
          hint="Choose how you want to hear about trends, approvals, and performance."
        >
          <div className="space-y-3">
            <Toggle<PreferencesFormValues>
              name="emailAlerts"
              label="Email alerts"
              description="Receive approval reminders and publishing alerts by email."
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
