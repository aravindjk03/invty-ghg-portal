/**
 * Building blocks shared by every Settings section (ADR-002).
 *
 * A section is one or more panels. A panel is a titled sheet of rows; a row is
 * a label and a line of explanation on the left and its control on the right.
 * Saving follows one rule: fields that save as you type show a brief "Saved",
 * and forms that save to the server show a footer with Discard and Save only
 * once something has changed.
 */
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, AlertTriangle } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

/** True when any key differs. Values are compared as given (strings here). */
export function isDirty<T extends Record<string, unknown>>(current: T, saved: T): boolean {
  const keys = new Set([...Object.keys(current), ...Object.keys(saved)]);
  for (const key of keys) {
    if (current[key] !== saved[key]) return true;
  }
  return false;
}

export const SectionHeader: React.FC<{ id: string; title: string; description: string }> = ({ id, title, description }) => (
  <div className="mb-6">
    <h2 id={id} tabIndex={-1} className="text-xl font-semibold text-brand-heading tracking-tight outline-none">
      {title}
    </h2>
    <p className="mt-1 text-[14px] text-brand-muted leading-relaxed max-w-2xl">{description}</p>
  </div>
);

export interface SettingsPanelProps {
  title?: string;
  description?: React.ReactNode;
  /** Right of the title: a badge or a small action. */
  aside?: React.ReactNode;
  footer?: React.ReactNode;
  tone?: 'default' | 'danger';
  children: React.ReactNode;
  className?: string;
  'data-testid'?: string;
  id?: string;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  title, description, aside, footer, tone = 'default', children, className = '', id, ...rest
}) => {
  const headingId = useId();
  return (
    <section
      id={id}
      aria-labelledby={title ? headingId : undefined}
      data-testid={rest['data-testid']}
      className={`rounded-lg border bg-surface-raised ${tone === 'danger' ? 'border-red-200' : 'border-border'} ${className}`}
    >
      {title && (
        <header className="flex items-start justify-between gap-4 px-5 sm:px-6 pt-5">
          <div className="min-w-0">
            <h3 id={headingId} className={`text-[15px] font-semibold ${tone === 'danger' ? 'text-red-800' : 'text-brand-heading'}`}>
              {title}
            </h3>
            {description && <p className="mt-1 text-[13px] text-brand-muted leading-relaxed">{description}</p>}
          </div>
          {aside && <div className="flex-shrink-0">{aside}</div>}
        </header>
      )}
      <div className={`px-5 sm:px-6 ${title ? 'pt-2' : 'pt-1'} pb-1 divide-y divide-border`}>{children}</div>
      {footer}
    </section>
  );
};

export interface SettingsRowProps {
  label: React.ReactNode;
  description?: React.ReactNode;
  /** id of the control, so the label is clickable and read with it. */
  htmlFor?: string;
  hint?: React.ReactNode;
  children?: React.ReactNode;
  /** Put the control under the text at every width (wide tables, lists). */
  stacked?: boolean;
}

export const SettingsRow: React.FC<SettingsRowProps> = ({ label, description, htmlFor, hint, children, stacked }) => (
  <div className={`py-4 grid gap-3 ${stacked ? '' : 'md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-8'} items-start`}>
    <div className="min-w-0">
      <div className="flex items-center gap-2 min-h-[20px]">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-[14px] font-medium text-brand-heading">{label}</label>
        ) : (
          <span className="text-[14px] font-medium text-brand-heading">{label}</span>
        )}
        {hint}
      </div>
      {description && <p className="mt-1 text-[13px] text-brand-muted leading-relaxed">{description}</p>}
    </div>
    {children !== undefined && <div className="min-w-0">{children}</div>}
  </div>
);

/**
 * Panel footer for a server-backed form. Quiet until something changes, then
 * offers Discard and Save. A note (who can edit, what it affects) sits left.
 */
export const PanelFooter: React.FC<{
  dirty: boolean;
  saving?: boolean;
  onSave?: () => void;
  onDiscard?: () => void;
  note?: React.ReactNode;
  saveLabel?: string;
  /** For a <form>: the Save button submits it. */
  submit?: boolean;
  disabled?: boolean;
  error?: string | null;
}> = ({ dirty, saving, onSave, onDiscard, note, saveLabel = 'Save', submit, disabled, error }) => (
  // While there are unsaved changes the footer sticks to the bottom of the
  // screen, so Save stays in reach on a long panel.
  <div className={`flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-3 border-t rounded-b-lg transition-colors duration-200 ${
    dirty
      ? 'sticky bottom-[var(--bottombar-h,0px)] z-sticky bg-blue-50 border-blue-200 shadow-[0_-6px_16px_-10px_rgba(16,24,40,0.25)]'
      : 'bg-surface border-border'}`}
  >
    <div className="text-[13px] min-w-0 flex-1">
      {error ? (
        <p role="alert" className="text-status-danger flex items-center gap-1.5"><AlertTriangle size={14} />{error}</p>
      ) : dirty ? (
        <p className="text-brand-heading font-medium" aria-live="polite">You have unsaved changes</p>
      ) : (
        <div className="text-brand-muted">{note}</div>
      )}
    </div>
    {(onSave || submit) && (
      <div className="flex items-center gap-2">
        {dirty && onDiscard && (
          <Button type="button" variant="ghost" size="sm" onClick={onDiscard} disabled={saving}>Discard</Button>
        )}
        <Button
          type={submit ? 'submit' : 'button'}
          size="sm"
          onClick={submit ? undefined : onSave}
          disabled={!dirty || saving || disabled}
        >
          {saving ? 'Saving…' : saveLabel}
        </Button>
      </div>
    )}
  </div>
);

/**
 * "Saved" shown beside a row for a moment after a field that saves as you
 * type has changed. Call flash() from its onChange.
 */
export function useSavedFlash(ms = 1600): [boolean, () => void] {
  const [shown, setShown] = useState(false);
  const timer = useRef<number>();
  const flash = useCallback(() => {
    setShown(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setShown(false), ms);
  }, [ms]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return [shown, flash];
}

export const SavedHint: React.FC<{ shown: boolean }> = ({ shown }) => (
  <AnimatePresence>
    {shown && (
      <motion.span
        initial={{ opacity: 0, y: 2 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        className="inline-flex items-center gap-1 text-[12px] font-medium text-emerald-700"
        role="status"
      >
        <Check size={13} /> Saved
      </motion.span>
    )}
  </AnimatePresence>
);

/** Fades a section in when it is opened; still when motion is reduced. */
/** Calls `onMount` once, after the elements around it are in the page. */
const MountSignal: React.FC<{ onMount?: () => void }> = ({ onMount }) => {
  useEffect(() => { onMount?.(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
};

/**
 * Fades one section out and the next in. `onEnter` runs once the new section
 * is mounted (after the old one has left), so focus can be moved onto it.
 */
export const SectionTransition: React.FC<{ id: string; children: React.ReactNode; onEnter?: () => void }> = ({ id, children, onEnter }) => {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={id}
        initial={reduce ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduce ? undefined : { opacity: 0, y: -4 }}
        transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
      >
        {children}
        <MountSignal onMount={onEnter} />
      </motion.div>
    </AnimatePresence>
  );
};

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  /** What will happen, in plain words. */
  body: React.ReactNode;
  confirmLabel: string;
  /** When set, the button stays disabled until this is typed (case-insensitive). */
  typeToConfirm?: string;
  tone?: 'danger' | 'default';
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/** In-app replacement for window.confirm / window.prompt. */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open, title, body, confirmLabel, typeToConfirm, tone = 'danger', busy, onConfirm, onClose,
}) => {
  const [typed, setTyped] = useState('');
  const inputId = useId();
  useEffect(() => { if (!open) setTyped(''); }, [open]);
  const ok = !typeToConfirm || typed.trim().toLowerCase() === typeToConfirm.toLowerCase();

  return (
    <Modal
      isOpen={open}
      onClose={busy ? () => undefined : onClose}
      title={title}
      footer={(
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            size="sm"
            onClick={onConfirm}
            disabled={!ok || busy}
          >
            {busy ? 'Working…' : confirmLabel}
          </Button>
        </div>
      )}
    >
      <div className="space-y-3">
        <div className="text-[14px] text-brand-body leading-relaxed">{body}</div>
        {typeToConfirm && (
          <div>
            <label htmlFor={inputId} className="block text-[13px] text-brand-body mb-1.5">
              Type <strong className="font-semibold text-brand-heading select-all">{typeToConfirm}</strong> to confirm
            </label>
            <Input
              id={inputId}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && ok && !busy) onConfirm(); }}
            />
          </div>
        )}
      </div>
    </Modal>
  );
};

/** Shared look for a native <select> or <input> inside settings rows. */
export const fieldClass =
  'w-full h-10 px-3 rounded-md border border-border bg-surface-raised text-[14px] text-brand-body '
  + 'hover:border-border-strong focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 '
  + 'disabled:bg-surface disabled:text-brand-muted disabled:cursor-not-allowed transition-colors';
