/**
 * Settings, Data & backup and Danger zone. The actions are the ones Settings
 * always had; what changed is where they sit and that anything which
 * overwrites or deletes now asks in an in-app dialog, not a browser box.
 */
import React, { useRef, useState } from 'react';
import { Download, Upload, RefreshCw, BookOpen, Trash2, FileJson } from 'lucide-react';
import { useGHG } from '../../context/GHGContext';
import { usePlan } from '../../context/PlanContext';
import { createBackup, restoreBackup, BackupError } from '../../services/backupService';
import { ghgService } from '../../services/ghgService';
import { orgService } from '../../services/orgService';
import { authService } from '../../services/authService';
import { PRE_SYNC_BACKUP_KEY } from '../../services/inventorySync';
import { Button } from '../ui/Button';
import { ConfirmDialog, SectionHeader, SettingsPanel, SettingsRow } from './SettingsKit';
import { accountIdentity } from './AccountSection';

export const DataSection: React.FC<{ headingId: string }> = ({ headingId }) => {
  const {
    companyName, scope1Entries, scope2Entries, scope3Entries,
    recalculateAll, loadExampleInventory, addToast,
  } = useGHG();
  const fileInput = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ name: string; data: unknown } | null>(null);
  const [exampleOpen, setExampleOpen] = useState(false);
  const [previousCopy, setPreviousCopy] = useState<string | null>(() => {
    try { return localStorage.getItem(PRE_SYNC_BACKUP_KEY); } catch { return null; }
  });
  const rows = scope1Entries.length + scope2Entries.length + scope3Entries.length;

  const downloadBackup = () => {
    // Everything the app persists, so restoring puts the inventory back under
    // the same settings it was calculated under.
    const backup = createBackup();
    const safeName = companyName.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'inventory';
    ghgService.exportJson(backup, `${safeName}-GHG-backup.json`);
    addToast('success', `Backup saved — ${Object.keys(backup.entries).length} stored settings and registers`);
  };

  const chooseFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        setPending({ name: file.name, data: JSON.parse(String(event.target?.result ?? '')) });
      } catch {
        addToast('error', 'That file is not valid JSON, so nothing was changed.');
      }
    };
    reader.readAsText(file);
  };

  const restore = () => {
    if (!pending) return;
    try {
      const { restored, rejected } = restoreBackup(pending.data);
      if (rejected.length > 0) {
        addToast('warning',
          `Restored ${restored.length} of ${restored.length + rejected.length} parts. `
          + `${rejected.length} could not be read and were left as they are.`);
      } else {
        addToast('success', `Backup restored — ${restored.length} parts. Reloading…`);
      }
      setPending(null);
      setTimeout(() => window.location.reload(), 900);
    } catch (err) {
      // Nothing was written: the inventory is exactly as it was.
      setPending(null);
      addToast('error', err instanceof BackupError ? err.message
        : 'That backup could not be read, so nothing was changed.');
    }
  };

  const downloadPreviousCopy = () => {
    if (!previousCopy) return;
    try {
      ghgService.exportJson(JSON.parse(previousCopy), 'inventory-before-company-copy-GHG-backup.json');
    } catch {
      addToast('error', 'That copy could not be read.');
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        id={headingId}
        title="Data & backup"
        description={`Your inventory holds ${rows} activity row${rows === 1 ? '' : 's'}. Keep a backup file of everything, and bring one back in.`}
      />

      <SettingsPanel title="Backup">
        <SettingsRow
          label="Download a backup"
          description="Every row, and the settings it is calculated under, in one JSON file."
        >
          <Button variant="secondary" onClick={downloadBackup} leftIcon={<Download size={15} />}>Download backup</Button>
        </SettingsRow>
        <SettingsRow
          label="Restore from a backup"
          description="Replaces what is here now with the file's contents. You will be asked before anything changes."
        >
          <input ref={fileInput} type="file" accept=".json,application/json" onChange={chooseFile} className="hidden" />
          <Button variant="secondary" onClick={() => fileInput.current?.click()} leftIcon={<Upload size={15} />}>
            Choose backup file
          </Button>
        </SettingsRow>
        {previousCopy && (
          <SettingsRow
            label="Earlier copy in this browser"
            description="This browser held a different inventory before your company's copy was loaded. It was kept."
          >
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" leftIcon={<Download size={14} />} onClick={downloadPreviousCopy}>Download it</Button>
              <Button variant="ghost" size="sm" onClick={() => {
                try { localStorage.removeItem(PRE_SYNC_BACKUP_KEY); } catch { /* ignore */ }
                setPreviousCopy(null);
              }}
              >
                Discard
              </Button>
            </div>
          </SettingsRow>
        )}
      </SettingsPanel>

      <SettingsPanel title="Calculations">
        <SettingsRow
          label="Recalculate"
          description="Runs every row through the engine again with the latest published factors."
        >
          <Button variant="secondary" onClick={recalculateAll} leftIcon={<RefreshCw size={15} />}>Recalculate all rows</Button>
        </SettingsRow>
        <SettingsRow
          label="Worked example"
          description="Loads a complete sample inventory to explore. It replaces the rows here, so download a backup first if you need them."
        >
          <Button variant="secondary" onClick={() => setExampleOpen(true)} leftIcon={<BookOpen size={15} />}>Load the example</Button>
        </SettingsRow>
      </SettingsPanel>

      <ConfirmDialog
        open={pending !== null}
        tone="danger"
        title="Restore this backup?"
        body={(
          <>
            <p className="flex items-center gap-2 font-medium text-brand-heading"><FileJson size={16} /> {pending?.name}</p>
            <p className="mt-2">Anything here that is not in the file is overwritten, and the page reloads. This cannot be undone.</p>
          </>
        )}
        confirmLabel="Restore backup"
        onConfirm={restore}
        onClose={() => setPending(null)}
      />
      <ConfirmDialog
        open={exampleOpen}
        tone="default"
        title="Load the worked example?"
        body={rows > 0
          ? `The ${rows} row${rows === 1 ? '' : 's'} here will be replaced by the example. Download a backup first if you need them.`
          : 'A complete sample inventory will be loaded to explore.'}
        confirmLabel="Load example"
        onConfirm={() => { setExampleOpen(false); loadExampleInventory(); }}
        onClose={() => setExampleOpen(false)}
      />
    </div>
  );
};

type DangerAction = 'clear' | 'server' | 'account' | null;

export const DangerSection: React.FC<{ headingId: string }> = ({ headingId }) => {
  const { currentUser, resetToDefaults, addToast, logout, scope1Entries, scope2Entries, scope3Entries } = useGHG();
  const { browserOnly, role } = usePlan();
  const [open, setOpen] = useState<DangerAction>(null);
  const [busy, setBusy] = useState(false);
  const rows = scope1Entries.length + scope2Entries.length + scope3Entries.length;
  const identity = currentUser ? accountIdentity(currentUser) : null;
  const isServerAdmin = !browserOnly && role === 'admin';

  const deleteServerCopy = async () => {
    setBusy(true);
    try {
      await orgService.deleteInventory();
      addToast('success', 'The company inventory was deleted from the server.');
      setOpen(null);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'It could not be deleted.');
    } finally {
      setBusy(false);
    }
  };

  const deleteAccount = async () => {
    if (!identity) return;
    setBusy(true);
    try {
      await authService.deleteAccount(identity.confirmWord);
      addToast('info', 'Your account has been deleted.');
      await logout();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'The account could not be deleted.');
      setBusy(false);
    }
  };

  const item = (label: string, description: React.ReactNode, action: string, onClick: () => void) => (
    <SettingsRow label={label} description={description}>
      <div className="md:flex md:justify-end">
        <Button
          variant="secondary"
          onClick={onClick}
          leftIcon={<Trash2 size={15} />}
          className="!text-red-700 !border-red-200 hover:!bg-red-50 hover:!border-red-300"
        >
          {action}
        </Button>
      </div>
    </SettingsRow>
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        id={headingId}
        title="Danger zone"
        description="Actions here cannot be undone. Each one asks you to confirm."
      />

      <SettingsPanel tone="danger">
        {item(
          'Clear all activity rows',
          `Deletes the ${rows} row${rows === 1 ? '' : 's'} in this inventory. Your organisation, period and settings are kept.`,
          'Clear rows',
          () => setOpen('clear'),
        )}
        {isServerAdmin && item(
          'Delete the company inventory from the server',
          'Removes the copy saved on the server for your whole company. This browser keeps its copy until you sign out.',
          'Delete from server',
          () => setOpen('server'),
        )}
        {identity && item(
          'Delete my account',
          identity.trial
            ? 'Removes your trial profile from this browser. Your inventory stays here until you clear it.'
            : 'Removes your account and everything stored with it on the server.',
          'Delete account',
          () => setOpen('account'),
        )}
      </SettingsPanel>

      <ConfirmDialog
        open={open === 'clear'}
        title="Clear all activity rows?"
        body={`All ${rows} row${rows === 1 ? '' : 's'} will be deleted. Your organisation, period and settings are kept. This cannot be undone.`}
        confirmLabel="Clear rows"
        typeToConfirm="CLEAR"
        onConfirm={() => { resetToDefaults(); setOpen(null); }}
        onClose={() => setOpen(null)}
      />
      <ConfirmDialog
        open={open === 'server'}
        title="Delete the company inventory from the server?"
        body="Everyone in your company loses the server copy. This browser keeps its copy until you sign out."
        confirmLabel="Delete from server"
        typeToConfirm="DELETE"
        busy={busy}
        onConfirm={() => { void deleteServerCopy(); }}
        onClose={() => setOpen(null)}
      />
      {identity && (
        <ConfirmDialog
          open={open === 'account'}
          title="Delete your account?"
          body={identity.trial
            ? 'Your trial profile is removed from this browser. Your inventory stays here until you clear it.'
            : 'Your account and everything stored with it on the server are removed, and you are signed out.'}
          confirmLabel="Delete account"
          typeToConfirm={identity.confirmWord}
          busy={busy}
          onConfirm={() => { void deleteAccount(); }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
};
