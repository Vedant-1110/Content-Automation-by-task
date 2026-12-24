import { Input } from '../../../components/ui';
import type { ComposerDraftState } from '../types';

export function PersonalizeSection({
  draft,
  onChange,
}: {
  draft: ComposerDraftState;
  onChange: (patch: Partial<ComposerDraftState>) => void;
}) {
  const p = draft.personalize || {};
  const updateP = (key: keyof NonNullable<ComposerDraftState['personalize']>, val: string) => {
    onChange({
      personalize: {
        ...p,
        [key]: val,
      },
    });
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-[var(--qs-text)]">Personalize your script</h2>
        <p className="text-xs text-[var(--qs-text-secondary)]">
          Answer in your own words. Your {draft.nicheName} niche, language ({draft.language}), tone ({draft.tone}), and saved preferences &amp; topics are applied automatically.
        </p>
      </div>

      <Input
        label="1. What is the main lesson you want viewers to remember?"
        value={p.keyTakeaway || ''}
        onChange={(e) => updateP('keyTakeaway', e.target.value)}
        placeholder="Write one simple sentence"
        hint='Example: "Starting a ₹500 SIP at age 22 beats investing ₹5,000 at age 32."'
      />
      <Input
        label="2. What is your personal story or honest opinion on this?"
        value={p.personalAngle || ''}
        onChange={(e) => updateP('personalAngle', e.target.value)}
        placeholder="Share a quick experience or strong view"
        hint='Example: "I waited 3 years to start investing because I thought my salary was too small."'
      />
      <Input
        label="3. What common mistake or myth should we call out?"
        value={p.painPoint || ''}
        onChange={(e) => updateP('painPoint', e.target.value)}
        placeholder="What do most beginners get wrong?"
        hint='Example: "Most people think you need ₹10,000+ or market timing to start."'
      />
      <Input
        label="4. Share one real number, example, or proof"
        value={p.proofOrExample || ''}
        onChange={(e) => updateP('proofOrExample', e.target.value)}
        placeholder="A stat, comparison, or real-life example"
        hint='Example: "₹2,000/month at 12% for 20 years grows to ~₹20 Lakhs."'
      />
      <Input
        label="5. What should viewers do at the end of the video?"
        value={p.cta || ''}
        onChange={(e) => updateP('cta', e.target.value)}
        placeholder="Your closing call-to-action"
        hint='Example: "Comment SIP and I will send you my free beginner checklist."'
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <Input
          label="Required keywords or exact phrases (optional)"
          value={p.requiredKeywords || ''}
          onChange={(e) => updateP('requiredKeywords', e.target.value)}
          placeholder="e.g. compounding, SIP, start early"
          hint="Must appear naturally in the spoken script."
        />
        <Input
          label="Words or phrases to avoid (optional)"
          value={p.restrictedKeywords || ''}
          onChange={(e) => updateP('restrictedKeywords', e.target.value)}
          placeholder="e.g. guaranteed returns, get rich quick"
          hint="Excluded from the generated script."
        />
      </div>
    </div>
  );
}
