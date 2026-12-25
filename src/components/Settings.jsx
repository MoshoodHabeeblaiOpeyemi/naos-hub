import { useState, useEffect } from 'react';
import { auth, db } from '../firebase';
import { updateProfile } from 'firebase/auth';
import { deleteUser } from 'firebase/auth';
import { collection, doc, getDocs, query, updateDoc, where, deleteDoc } from 'firebase/firestore';
import ImageUploader from './ImageUploader.jsx';
import ConfirmModal from './ConfirmModal.jsx';

export default function Settings({
  isOpen = true,
  onClose,
  userProfile,
  onProfileUpdated,
  standalone = false,
}) {
  const uid = auth?.currentUser?.uid;

  const [name,     setName]     = useState(userProfile?.name     || '');
  const [username, setUsername] = useState(userProfile?.username || '');
  const [photoURL, setPhotoURL] = useState(userProfile?.photoURL || '');
  const [phone,    setPhone]    = useState(userProfile?.phone    || '');
  const [dept,     setDept]     = useState(userProfile?.dept     || '');
  const [bio,      setBio]      = useState(userProfile?.bio      || '');
  const [saving,   setSaving]   = useState(false);
  const [status,   setStatus]   = useState(null);

  // Delete account state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting,          setDeleting]          = useState(false);

  // Sync when profile or modal open state changes
  useEffect(() => {
    if (!userProfile) return;
    setName(userProfile.name     || '');
    setUsername(userProfile.username || '');
    setPhotoURL(userProfile.photoURL || '');
    setPhone(userProfile.phone    || '');
    setDept(userProfile.dept     || '');
    setBio(userProfile.bio      || '');
    setStatus(null);
  }, [userProfile, isOpen]);

  // ESC key dismiss
  useEffect(() => {
    if (standalone || !isOpen) return;
    const handler = (e) => { if (e.key === 'Escape' && onClose) onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen, onClose, standalone]);

  if (!standalone && !isOpen) return null;

  // ── Save profile ────────────────────────────────────────────────────────
  const handleSave = async (e) => {
    e.preventDefault();
    setStatus(null);

    if (!db || !uid) {
      setStatus({ type: 'error', text: 'Please sign in to save settings.' });
      return;
    }

    const cleanName     = name.trim();
    const cleanUsername = username.trim().toLowerCase().replace(/^@+/, '');

    if (!cleanName) {
      setStatus({ type: 'error', text: 'Full Name is required.' });
      return;
    }

    // Username is optional — validate only when provided
    if (cleanUsername && !/^[a-z0-9_]{3,20}$/.test(cleanUsername)) {
      setStatus({ type: 'error', text: 'Username must be 3–20 chars: lowercase letters, numbers, underscores.' });
      return;
    }

    setSaving(true);
    try {
      // Check username uniqueness only if it changed and is non-empty
      if (cleanUsername && cleanUsername !== (userProfile?.username || '').toLowerCase()) {
        const snap = await getDocs(query(collection(db, 'users'), where('username', '==', cleanUsername)));
        if (snap.docs.some((d) => d.id !== uid)) {
          setStatus({ type: 'error', text: `@${cleanUsername} is already taken.` });
          setSaving(false);
          return;
        }
      }

      const updates = {
        name:      cleanName,
        username:  cleanUsername || null,
        photoURL:  photoURL.trim() || null,
        phone:     phone.trim()   || null,
        dept:      dept.trim()    || null,
        bio:       bio.trim()     || null,
        updatedAt: new Date().toISOString(),
      };

      // 1. Update Firestore user document
      await updateDoc(doc(db, 'users', uid), updates);

      // 2. Sync Firebase Auth profile so auth.currentUser.photoURL stays current
      //    (used by services that read from Auth, e.g. FCM sender name)
      if (auth?.currentUser) {
        try {
          await updateProfile(auth.currentUser, {
            displayName: cleanName,
            photoURL:    photoURL.trim() || null,
          });
        } catch (authErr) {
          // Non-fatal — Firestore is the source of truth for us; log but don't block
          console.warn('[Settings] updateProfile failed (non-fatal):', authErr.message);
        }
      }

      // 3. Propagate to App state immediately — no refetch needed
      if (onProfileUpdated) onProfileUpdated(updates);
      setStatus({ type: 'success', text: 'Profile saved successfully!' });
    } catch (err) {
      console.error('Failed to update settings:', err);
      setStatus({ type: 'error', text: err.message || 'Failed to update settings.' });
    } finally {
      setSaving(false);
    }
  };

  // ── Delete account ───────────────────────────────────────────────────────
  const handleDeleteAccount = async () => {
    setShowDeleteConfirm(false);
    if (!uid || !auth?.currentUser) return;
    setDeleting(true);
    setStatus(null);
    try {
      // 1. Delete Firestore document
      if (db) await deleteDoc(doc(db, 'users', uid));
      // 2. Delete Firebase Auth user
      await deleteUser(auth.currentUser);
      // Auth listener in App.jsx will handle logout/redirect automatically
    } catch (err) {
      console.error('Delete account error:', err);
      if (err.code === 'auth/requires-recent-login') {
        setStatus({
          type: 'error',
          text: 'For security, please log out and log back in, then try deleting again.',
        });
      } else {
        setStatus({ type: 'error', text: err.message || 'Failed to delete account.' });
      }
      setDeleting(false);
    }
  };

  // ── Shared field class ────────────────────────────────────────────────────
  const f = 'w-full border border-naos-gray rounded-md px-3 py-2 text-sm text-naos-dark focus:outline-none focus:ring-2 focus:ring-naos-green focus:border-transparent transition';

  const formContent = (
    <div className="bg-white rounded-xl p-6 sm:p-8 max-w-lg w-full shadow-2xl border border-naos-gray/30 relative max-h-[90vh] overflow-y-auto">
      {/* Close button */}
      {!standalone && onClose && (
        <button type="button" onClick={onClose}
          className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 p-1 rounded-md transition cursor-pointer" aria-label="Close">
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      )}

      {/* Header */}
      <div className="flex items-center gap-4 mb-6 pb-4 border-b border-naos-gray/30">
        {photoURL ? (
          <img src={photoURL} alt={name || 'Profile'}
            className="h-16 w-16 rounded-full object-cover border-2 border-naos-green shadow-xs"
            onError={(e) => { e.currentTarget.style.display = 'none'; }} />
        ) : (
          <div className="h-16 w-16 rounded-full bg-naos-green text-naos-gold flex items-center justify-center font-bold text-2xl shrink-0">
            {(name || username || 'M').charAt(0).toUpperCase()}
          </div>
        )}
        <div>
          <h2 className="text-xl font-bold text-naos-dark">Profile Settings</h2>
          <p className="text-xs text-naos-text/70">Update your picture, username, and profile details.</p>
        </div>
      </div>

      {/* Status message */}
      {status && (
        <div className={`mb-4 rounded-lg p-3 text-xs font-medium border ${
          status.type === 'success' ? 'bg-green-100 text-green-800 border-green-200' : 'bg-red-100 text-red-800 border-red-200'
        }`}>
          {status.text}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        {/* Profile picture — 1:1 crop enforced */}
        <div>
          <label className="block text-xs font-semibold uppercase text-naos-text mb-1.5">Profile Picture</label>
          <ImageUploader
            value={photoURL}
            onImageUploaded={(url) => setPhotoURL(url)}
            label="Upload Profile Picture from Gallery"
            compact
            crop="square"
            maxSizeMB={2}
          />
        </div>

        {/* Username */}
        <div>
          <label htmlFor="s-username" className="block text-xs font-semibold uppercase text-naos-text mb-1">
            Username <span className="text-naos-text/50 font-normal lowercase">(optional)</span>
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-naos-text/60 font-semibold text-sm">@</span>
            <input id="s-username" type="text" value={username} onChange={(e) => setUsername(e.target.value)}
              placeholder="yourhandle" className={`${f} pl-7`} />
          </div>
          <p className="mt-1 text-[11px] text-naos-text/60">3–20 chars · lowercase letters, numbers, underscores.</p>
        </div>

        {/* Full Name */}
        <div>
          <label htmlFor="s-name" className="block text-xs font-semibold uppercase text-naos-text mb-1">
            Full Name <span className="text-red-500">*</span>
          </label>
          <input id="s-name" type="text" value={name} onChange={(e) => setName(e.target.value)} required className={f} />
        </div>

        {/* Bio */}
        <div>
          <label htmlFor="s-bio" className="block text-xs font-semibold uppercase text-naos-text mb-1">Bio</label>
          <textarea id="s-bio" rows="3" value={bio} onChange={(e) => setBio(e.target.value)}
            maxLength={200}
            placeholder="A short description about yourself…"
            className={`${f} resize-none`} />
          <p className="mt-0.5 text-[11px] text-naos-text/50 text-right">{bio.length}/200</p>
        </div>

        {/* Phone & Dept */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="s-phone" className="block text-xs font-semibold uppercase text-naos-text mb-1">Phone Number</label>
            <input id="s-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={f} />
          </div>
          <div>
            <label htmlFor="s-dept" className="block text-xs font-semibold uppercase text-naos-text mb-1">Department</label>
            <input id="s-dept" type="text" value={dept} onChange={(e) => setDept(e.target.value)} className={f} />
          </div>
        </div>

        <div className="pt-2 flex items-center justify-end gap-3">
          {!standalone && onClose && (
            <button type="button" onClick={onClose}
              className="rounded-md border border-naos-gray px-4 py-2 text-xs font-semibold text-naos-dark hover:bg-naos-gray/20 transition cursor-pointer">
              Close
            </button>
          )}
          <button type="submit" disabled={saving}
            className="inline-flex items-center gap-2 rounded-md bg-naos-green px-6 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-naos-dark disabled:opacity-50 cursor-pointer">
            {saving ? (
              <><div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />Saving…</>
            ) : 'Save Changes'}
          </button>
        </div>
      </form>

      {/* ── Danger Zone ─────────────────────────────────────────────────── */}
      <div className="mt-8 border-t border-red-200 pt-6">
        <h3 className="text-sm font-bold text-red-600 mb-1 flex items-center gap-2">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
          </svg>
          Danger Zone
        </h3>
        <p className="text-xs text-naos-text/70 mb-3">
          Once you delete your account, all your data will be permanently removed. This cannot be undone.
        </p>
        <button
          type="button"
          disabled={deleting}
          onClick={() => setShowDeleteConfirm(true)}
          className="inline-flex items-center gap-2 rounded-md border border-red-300 bg-red-50 px-4 py-2 text-xs font-bold text-red-600 hover:bg-red-100 transition cursor-pointer disabled:opacity-50"
        >
          {deleting ? (
            <><div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-red-600 border-t-transparent" />Deleting…</>
          ) : (
            <><svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>Delete My Account</>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {standalone ? (
        <section className="py-12 bg-naos-gray/30 min-h-[calc(100vh-16rem)] flex justify-center px-4">
          {formContent}
        </section>
      ) : (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4"
          onClick={onClose}
          role="dialog" aria-modal="true" aria-label="Profile Settings"
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg">
            {formContent}
          </div>
        </div>
      )}

      {/* Delete confirmation modal */}
      <ConfirmModal
        isOpen={showDeleteConfirm}
        title="Delete Your Account"
        message="Are you sure? This will permanently delete your account. If you register again in the future, you will have to pay the registration fee again."
        confirmText="Yes, Delete My Account"
        cancelText="Cancel"
        isDestructive={true}
        onConfirm={handleDeleteAccount}
        onCancel={() => setShowDeleteConfirm(false)}
      />
    </>
  );
}
