import { useRef, useState, type DragEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload, Sparkles, FileText, ArrowRight, Video, PenLine } from 'lucide-react';
import { Button, PageHeader } from '../../components/ui';

export function CreatePage() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleContinueText = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const wordCount = trimmed.split(/\s+/).length;
    const isLongScript = trimmed.length > 140 || wordCount > 22 || trimmed.includes('\n');
    navigate('/dashboard/composer', {
      state: isLongScript
        ? { initialScript: trimmed, treatedAsScript: true, section: 'script' }
        : { initialTopic: trimmed, section: 'script' },
    });
  };

  const handleVideoFile = (file: File) => {
    const objectUrl = URL.createObjectURL(file);
    navigate('/dashboard/composer', {
      state: {
        initialVideoFile: file,
        initialVideoUrl: objectUrl,
        initialVideoName: file.name,
        initialVideoSize: file.size,
        section: 'video',
      },
    });
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('video/')) {
      handleVideoFile(file);
    }
  };

  return (
    <div className="mx-auto max-w-[840px] py-2 sm:py-6 space-y-6 sm:space-y-8">
      <PageHeader
        title="Create Content"
        subtitle="Pick any starting point below—skip straight to what you need, or follow all 7 stages through Review & Publish."
      />

      {/* Starting Options Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
        <button
          type="button"
          onClick={() => navigate('/dashboard/composer', { state: { section: 'idea' } })}
          className="rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-pastel-lavender)] p-4 text-left shadow-[var(--qs-shadow-sm)] hover:translate-x-[-1px] hover:translate-y-[-1px] transition-transform space-y-1.5"
        >
          <Sparkles className="h-4 w-4 text-[var(--qs-text)]" />
          <p className="font-bold text-[var(--qs-text)]">Start with an Idea</p>
          <p className="text-[11px] text-[var(--qs-text-secondary)]">Pick a niche topic or explore trends</p>
        </button>
        <button
          type="button"
          onClick={() => document.getElementById('create-input')?.focus()}
          className="rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-pastel-blue)] p-4 text-left shadow-[var(--qs-shadow-sm)] hover:translate-x-[-1px] hover:translate-y-[-1px] transition-transform space-y-1.5"
        >
          <PenLine className="h-4 w-4 text-[var(--qs-text)]" />
          <p className="font-bold text-[var(--qs-text)]">Paste a Script</p>
          <p className="text-[11px] text-[var(--qs-text-secondary)]">Jump straight into production</p>
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-pastel-yellow)] p-4 text-left shadow-[var(--qs-shadow-sm)] hover:translate-x-[-1px] hover:translate-y-[-1px] transition-transform space-y-1.5"
        >
          <Video className="h-4 w-4 text-[var(--qs-text)]" />
          <p className="font-bold text-[var(--qs-text)]">Upload Video</p>
          <p className="text-[11px] text-[var(--qs-text-secondary)]">Add cover, details &amp; schedule</p>
        </button>
        <button
          type="button"
          onClick={() => navigate('/dashboard/drafts')}
          className="rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-pastel-green)] p-4 text-left shadow-[var(--qs-shadow-sm)] hover:translate-x-[-1px] hover:translate-y-[-1px] transition-transform space-y-1.5"
        >
          <FileText className="h-4 w-4 text-[var(--qs-text)]" />
          <p className="font-bold text-[var(--qs-text)]">Continue Draft</p>
          <p className="text-[11px] text-[var(--qs-text-secondary)]">Resume saved Composer work</p>
        </button>
      </div>

      <div className="rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 sm:p-6 space-y-4">
        <label htmlFor="create-input" className="block text-[13px] font-medium text-[var(--qs-text)]">
          Type a topic or paste a script
        </label>
        <textarea
          id="create-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. 3 SIP mistakes beginners make in India — or paste your full script here"
          className="w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] p-3.5 text-sm text-[var(--qs-text)] placeholder:text-[var(--qs-text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--qs-accent)]"
        />
        <div className="flex items-center justify-end">
          <Button variant="primary" onClick={handleContinueText} disabled={!text.trim()}>
            Start creating
          </Button>
        </div>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`rounded-[var(--qs-radius-panel)] border-2 border-dashed p-6 text-center transition-colors ${
          dragging
            ? 'border-[var(--qs-accent)] bg-[var(--qs-accent-soft)]'
            : 'border-[var(--qs-divider)] bg-[var(--qs-surface)]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleVideoFile(file);
          }}
        />
        <Upload className="mx-auto h-6 w-6 text-[var(--qs-text-secondary)]" />
        <p className="mt-2 text-sm font-medium text-[var(--qs-text)]">
          Already have a ready video? Drop it here
        </p>
        <p className="mt-0.5 text-xs text-[var(--qs-text-secondary)]">
          MP4, MOV, or WebM up to 2 GB. Uploads start immediately.
        </p>
        <div className="mt-3">
          <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
            Choose video file
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[var(--qs-divider)]/20 text-xs text-[var(--qs-text-secondary)]">
        <span>
          Workflow: 1. Idea → 2. Personalize → 3. Script → 4. Video → 5. Thumbnail → 6. Post Details → 7. Review &amp; Publish
        </span>
        <button
          type="button"
          onClick={() => navigate('/dashboard/drafts')}
          className="inline-flex items-center gap-1 text-[var(--qs-accent)] hover:underline font-semibold shrink-0"
        >
          Open Drafts <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
