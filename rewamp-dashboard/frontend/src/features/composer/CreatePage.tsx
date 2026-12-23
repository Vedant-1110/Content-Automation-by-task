import { useRef, useState, type DragEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload, Sparkles, FileText } from 'lucide-react';
import { Button } from '../../components/ui';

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
    <div className="mx-auto max-w-[720px] py-6 sm:py-12 space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--qs-text)]">
          What do you have?
        </h1>
        <p className="text-sm text-[var(--qs-text-secondary)]">
          Start with a topic, an existing script, or a ready video. You can skip any step you do not need.
        </p>
      </div>

      <div className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-5 space-y-4">
        <label htmlFor="create-input" className="block text-[13px] font-medium text-[var(--qs-text)]">
          Type a topic or paste a script
        </label>
        <textarea
          id="create-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. 3 SIP mistakes beginners make in India — or paste your full script here"
          className="w-full rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] p-3 text-sm text-[var(--qs-text)] placeholder:text-[var(--qs-text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--qs-accent)]"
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

      <div className="flex flex-wrap items-center justify-center gap-6 pt-2 text-sm">
        <button
          type="button"
          onClick={() => navigate('/dashboard/composer', { state: { section: 'idea' } })}
          className="inline-flex items-center gap-1.5 text-[var(--qs-accent)] hover:underline font-medium"
        >
          <Sparkles className="h-4 w-4" />
          Find me an idea
        </button>
        <button
          type="button"
          onClick={() => navigate('/dashboard/content?status=draft')}
          className="inline-flex items-center gap-1.5 text-[var(--qs-text-secondary)] hover:text-[var(--qs-text)] font-medium"
        >
          <FileText className="h-4 w-4" />
          Continue a draft
        </button>
      </div>
    </div>
  );
}
