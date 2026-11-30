import { useRef, useState } from 'react';
import { FolderOpen, UploadCloud } from 'lucide-react';
import { cn } from '@/components/ui/utils.js';
import { Button } from '@/components/ui/button.jsx';

/**
 * Dropzone file upload component (PRD §10.5 F).
 * The explicit Upload button opens the device file picker; drag and drop also works.
 */
export function Dropzone({ onFileChange, accept = '.xlsx,.xls,.xlsm,.json,.js,.bson', disabled = false }) {
  const inputRef = useRef(null);
  const [isDragActive, setIsDragActive] = useState(false);

  const formats = accept
    .split(',')
    .map((item) => item.trim().replace(/^\./, ''))
    .filter(Boolean);

  const handleDrop = (event) => {
    event.preventDefault();
    setIsDragActive(false);
    if (disabled) return;
    const file = event.dataTransfer.files[0];
    if (file) onFileChange(file);
  };

  const handleDragOver = (event) => {
    event.preventDefault();
    if (!disabled) setIsDragActive(true);
  };

  const handleDragLeave = () => setIsDragActive(false);

  const handleFileInputChange = (event) => {
    const file = event.target.files[0];
    if (file) onFileChange(file);
    event.target.value = '';
  };

  return (
    <div
      className={cn(
        'group flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-9 text-center transition-[border-color,background-color,box-shadow,transform] duration-300 ease-out sm:py-12',
        disabled
          ? 'cursor-not-allowed border-border-subtle bg-surface-secondary opacity-60'
          : isDragActive
            ? 'scale-[1.01] border-brand-primary bg-brand-primary-surface shadow-brand-ambient'
            : 'border-brand-primary-border bg-gradient-lavender hover:border-brand-primary-light hover:shadow-card',
      )}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        aria-label="Choose a spreadsheet file"
        className="sr-only"
        onChange={handleFileInputChange}
        disabled={disabled}
        tabIndex={-1}
      />

      <span
        className={cn(
          'flex h-14 w-14 items-center justify-center rounded-2xl border border-border-subtle bg-surface-primary shadow-card transition-transform duration-300',
          !disabled && 'group-hover:scale-105',
          isDragActive && 'scale-110 text-brand-primary',
        )}
        aria-hidden="true"
      >
        <UploadCloud className={cn('h-7 w-7', disabled ? 'text-text-muted' : 'text-brand-primary')} />
      </span>

      <p className="mt-4 text-label-lg font-semibold text-text-primary sm:text-body-lg">
        {disabled ? 'Upload unavailable right now' : 'Drag and drop your file here'}
      </p>
      <p className="mt-1 text-body-sm text-text-muted">or open the file manager to choose one</p>

      <Button
        type="button"
        size="medium"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        className="mt-4 rounded-lg bg-gradient-brand px-5 font-semibold text-white shadow-brand-ambient transition-[background-image,box-shadow] duration-300 hover:bg-gradient-brand-hover hover:shadow-violet-ambient focus-visible:ring-brand-primary"
      >
        <FolderOpen className="mr-2 h-4 w-4" aria-hidden="true" />
        Upload file
      </Button>

      <ul className="mt-5 flex flex-wrap justify-center gap-1.5" aria-label="Accepted file types">
        {formats.map((format) => (
          <li
            key={format}
            className="rounded-md border border-border-subtle bg-surface-primary px-2 py-0.5 text-label-sm uppercase tracking-wide text-text-muted"
          >
            .{format}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-label-md text-text-muted">Maximum file size 50 MB</p>
    </div>
  );
}