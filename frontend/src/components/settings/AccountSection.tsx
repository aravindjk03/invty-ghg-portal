import React, { useRef, useState } from 'react';
import { Camera, ShieldCheck } from 'lucide-react';
import { useGHG } from '../../context/GHGContext';
import { authService, TRIAL_DELETE_WORD } from '../../services/authService';
import type { User } from '../../services/authService';
import { Button } from '../ui/Button';
import { PanelFooter, SectionHeader, SettingsPanel, SettingsRow, fieldClass } from './SettingsKit';

/**
 * Settings, Account: picture, name, sign-in and password. Deleting the account
 * lives in the Danger zone.
 */

/** The longest edge of a stored picture, in pixels. */
const AVATAR_SIZE = 128;

/**
 * Shrinks a chosen image to a small square in the browser and returns it
 * inline. The original file never leaves the machine, and what is stored is
 * something this page drew itself — not a link to somewhere else.
 */
function toAvatar(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      reject(new Error('Please choose a PNG, JPEG or WebP image.'));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      reject(new Error('That image is over 8 MB. Please choose a smaller one.'));
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const side = Math.min(image.width, image.height);
      const canvas = document.createElement('canvas');
      canvas.width = AVATAR_SIZE;
      canvas.height = AVATAR_SIZE;
      const context = canvas.getContext('2d');
      URL.revokeObjectURL(url);
      if (!context) {
        reject(new Error('This browser could not prepare the picture.'));
        return;
      }
      // Centre-crop to a square, then scale down.
      context.drawImage(
        image,
        (image.width - side) / 2, (image.height - side) / 2, side, side,
        0, 0, AVATAR_SIZE, AVATAR_SIZE,
      );
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That file could not be read as an image.'));
    };
    image.src = url;
  });
}

/** How the signed-in person is identified, and what they type to delete. */
export function accountIdentity(user: User): { trial: boolean; identifier: string; confirmWord: string; hasPassword: boolean } {
  const trial = authService.isTrialSession();
  const identifier = (user.email && !user.email.endsWith('@invty-auth.local')
    ? user.email
    : user.phone ?? user.email) ?? '';
  return {
    trial,
    identifier,
    confirmWord: trial ? TRIAL_DELETE_WORD : identifier,
    // A browser trial has no password at all; only a server email account does.
    hasPassword: !trial && (user.authProvider ?? 'email') === 'email',
  };
}

const PROVIDER_LABEL: Record<string, string> = {
  email: 'Email and password', google: 'Google', microsoft: 'Microsoft', mobile_otp: 'Mobile number', browser: 'Browser trial',
};

export const AccountSection: React.FC<{ headingId: string }> = ({ headingId }) => {
  const { currentUser, setCurrentUser, addToast } = useGHG();
  const fileInput = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(currentUser?.name ?? '');
  const [savingName, setSavingName] = useState(false);
  const [savingPicture, setSavingPicture] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changing, setChanging] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  if (!currentUser) return null;
  const { trial, identifier, hasPassword } = accountIdentity(currentUser);
  const nameDirty = name.trim() !== (currentUser.name ?? '').trim();

  const run = async (work: () => Promise<void>, setBusy: (busy: boolean) => void, onError?: (m: string) => void) => {
    setBusy(true);
    try {
      await work();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'That could not be saved.';
      if (onError) onError(message); else addToast('error', message);
    } finally {
      setBusy(false);
    }
  };

  const saveName = () => run(async () => {
    if (name.trim().length < 2) throw new Error('Please enter your name.');
    setCurrentUser(await authService.updateProfile({ name: name.trim() }));
    addToast('success', 'Your name has been updated.');
  }, setSavingName);

  const choosePicture = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    void run(async () => {
      const avatarUrl = await toAvatar(file);
      setCurrentUser(await authService.updateProfile({ avatarUrl }));
      addToast('success', 'Your picture has been updated.');
    }, setSavingPicture);
  };

  const removePicture = () => run(async () => {
    setCurrentUser(await authService.updateProfile({ avatarUrl: null }));
    addToast('info', 'Your picture has been removed.');
  }, setSavingPicture);

  const changePassword = (event: React.FormEvent) => {
    event.preventDefault();
    setPasswordError(null);
    void run(async () => {
      const message = await authService.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      addToast('success', message);
    }, setChanging, setPasswordError);
  };

  const passwordDirty = currentPassword !== '' || newPassword !== '';
  const passwordShort = newPassword.length > 0 && newPassword.length < 12;

  return (
    <div className="space-y-6">
      <SectionHeader
        id={headingId}
        title="Account"
        description="Your own profile and sign-in. These are yours, not the company's."
      />

      <SettingsPanel
        title="Profile"
        footer={(
          <PanelFooter
            dirty={nameDirty}
            saving={savingName}
            onSave={saveName}
            onDiscard={() => setName(currentUser.name ?? '')}
            note={trial ? 'Browser trial: stored in this browser only.' : 'Shown to your colleagues in Team.'}
          />
        )}
      >
        <SettingsRow label="Picture" description="PNG, JPEG or WebP. Cropped to a square and shrunk in your browser.">
          <div className="flex items-center gap-4">
            {currentUser.avatarUrl ? (
              <img src={currentUser.avatarUrl} alt="" className="w-14 h-14 rounded-full object-cover border border-border" />
            ) : (
              <div className="w-14 h-14 rounded-full bg-blue-600 text-white flex items-center justify-center text-lg font-semibold" aria-hidden>
                {currentUser.name?.charAt(0).toUpperCase() ?? 'U'}
              </div>
            )}
            <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={choosePicture} />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={savingPicture}
                onClick={() => fileInput.current?.click()}
                leftIcon={<Camera size={14} />}
              >
                {currentUser.avatarUrl ? 'Change' : 'Upload'}
              </Button>
              {currentUser.avatarUrl && (
                <Button variant="ghost" size="sm" onClick={removePicture} disabled={savingPicture}>Remove</Button>
              )}
            </div>
          </div>
        </SettingsRow>
        <SettingsRow label="Name" htmlFor="account-name">
          <input
            id="account-name"
            className={fieldClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && nameDirty) void saveName(); }}
            placeholder="Your full name"
            autoComplete="name"
          />
        </SettingsRow>
        <SettingsRow label="Signed in as" description={trial ? 'A browser trial has no server account.' : undefined}>
          <div className="flex flex-wrap items-center gap-2 min-h-[40px]">
            <span className="text-[14px] text-brand-heading font-medium break-all">{trial ? 'Browser trial' : identifier}</span>
            {!trial && (
              <span className="inline-flex items-center gap-1 text-[12px] text-brand-body bg-surface border border-border rounded-md px-2 py-0.5">
                <ShieldCheck size={12} className="text-emerald-700" />
                {PROVIDER_LABEL[currentUser.authProvider ?? 'email'] ?? 'Signed in'}
              </span>
            )}
          </div>
        </SettingsRow>
      </SettingsPanel>

      {hasPassword && (
        <form onSubmit={changePassword}>
          <SettingsPanel
            title="Password"
            description="Changing it signs you out on every other device."
            footer={(
              <PanelFooter
                dirty={passwordDirty}
                saving={changing}
                submit
                disabled={!currentPassword || newPassword.length < 12}
                saveLabel="Change password"
                onDiscard={() => { setCurrentPassword(''); setNewPassword(''); setPasswordError(null); }}
                error={passwordError}
                note="At least 12 characters."
              />
            )}
          >
            <SettingsRow label="Current password" htmlFor="pw-current">
              <input
                id="pw-current"
                type="password"
                autoComplete="current-password"
                className={fieldClass}
                value={currentPassword}
                onChange={(e) => { setCurrentPassword(e.target.value); setPasswordError(null); }}
              />
            </SettingsRow>
            <SettingsRow label="New password" htmlFor="pw-new">
              <input
                id="pw-new"
                type="password"
                autoComplete="new-password"
                className={fieldClass}
                value={newPassword}
                onChange={(e) => { setNewPassword(e.target.value); setPasswordError(null); }}
                aria-describedby="pw-new-help"
                placeholder="At least 12 characters"
              />
              <p id="pw-new-help" className={`mt-1.5 text-[12px] ${passwordShort ? 'text-amber-800' : 'text-brand-muted'}`}>
                {passwordShort ? `${12 - newPassword.length} more character${12 - newPassword.length === 1 ? '' : 's'} needed.` : 'A long passphrase is easier to remember and harder to guess.'}
              </p>
            </SettingsRow>
          </SettingsPanel>
        </form>
      )}
    </div>
  );
};
