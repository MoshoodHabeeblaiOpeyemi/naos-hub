import { useState, useEffect } from 'react';
import { auth, db } from '../firebase';
import { collection, doc, getDocs, query, updateDoc, where } from 'firebase/firestore';
import ImageUploader from './ImageUploader.jsx';

/**
 * Settings - Allows verified members to upload a Profile Picture (photoURL via ImgBB)
 * and update their @username (with Firestore uniqueness validation) and basic profile info.
 * Can be used as a modal (`isOpen`, `onClose`) or standalone page (`standalone`).
 */
export default function Settings({
  isOpen = true,
  onClose,
  userProfile,
  onProfileUpdated,
  standalone = false,
}) {
  const uid = auth?.currentUser?.uid;

  const [name, setName] = useState(userProfile?.name || '');
  const [username, setUsername] = useState(userProfile?.username || '');
  const [photoURL, setPhotoURL] = useState(userProfile?.photoURL || '');
  const [phone, setPhone] = useState(userProfile?.phone || '');
  const [dept, setDept] = useState(userProfile?.dept || '');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);

  useEffect(() => {
    if (!userProfile) return;
    setName(userProfile.name || '');
    setUsername(userProfile.username || '');
    setPhotoURL(userProfile.photoURL || '');
    setPhone(userProfile.phone || '');
    setDept(userProfile.dept || '');
    setStatus(null);
  }, [userProfile, isOpen]);

  useEffect(() => {
    if (standalone || !isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && onClose) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, standalone]);

  if (!standalone && !isOpen) return null;

  const handleSave = async (e) => {
    e.preventDefault();
    setStatus(null);

    if (!db || !uid) {
      setStatus({ type: 'error', text: 'Please sign in to save your settings.' });
      return;
    }

    const cleanName = name.trim();
    const cleanUsername = username.trim().toLowerCase().replace(/^@+/, '');

    if (!cleanName) {
      setStatus({ type: 'error', text: 'Full Name is required.' });
      return;
    }

    if (!/^[a-z0-9_]{3,20}$/.test(cleanUsername)) {
      setStatus({
        type: 'error',
        text: 'Username must be 3–20 characters and contain only letters, numbers, and underscores.',
      });
      return;
    }

    setSaving(true);
    try {
      const currentUsername = (userProfile?.username || '').toLowerCase();
      if (cleanUsername !== currentUsername) {
        const q = query(collection(db, 'users'), where('username', '==', cleanUsername));
        const snap = await getDocs(q);
        const takenByOther = snap.docs.some((d) => d.id !== uid);
        if (takenByOther) {
          setStatus({
            type: 'error',
            text: `The username @${cleanUsername} is already taken. Please choose another.`,
          });
          setSaving(false);
          return;
        }
      }

      const updates = {
        name: cleanName,
        username: cleanUsername,
        photoURL: photoURL.trim() || null,
        phone: phone.trim(),
        dept: dept.trim(),
        updatedAt: new Date().toISOString(),
      };

      await updateDoc(doc(db, 'users', uid), updates);

      if (onProfileUpdated) {
        onProfileUpdated(updates);
      }

      setStatus({ type: 'success', text: 'Profile settings saved successfully!' });
    } catch (err) {
      console.error('Failed to update settings:', err);
      setStatus({ type: 'error', text: err.message || 'Failed to update settings.' });
    } finally {
      setSaving(false);
    }
  };

  const formContent = (
    <div className="bg-white rounded-xl p-6 sm:p-8 max-w-lg w-full shadow-2xl border border-naos-gray/30 relative max-h-[90vh] overflow-y-auto">
      {!standalone && onClose && (
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 p-1 rounded-md transition cursor-pointer"
          aria-label="Close settings"
        >
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      )}

      <div className="flex items-center gap-4 mb-6 pb-4 border-b border-naos-gray/30">
        {photoURL ? (
          <img
            src={photoURL}
            alt={name || 'Profile'}
            className="h-16 w-16 rounded-full object-cover border-2 border-naos-green shadow-xs"
          />
        ) : (
          <div className="h-16 w-16 rounded-full bg-naos-green text-naos-gold flex items-center justify-center font-bold text-2xl shrink-0">
            {(name || username || 'M').charAt(0).toUpperCase()}
          </div>
        )}
        <div>
          <h2 className="text-xl font-bold text-naos-dark">Profile Settings</h2>
          <p className="text-xs text-naos-text/70">
            Update your profile picture, @username, and contact details.
          </p>
        </div>
      </div>

      {status && (
        <div
          className={`mb-4 rounded-lg p-3 text-xs font-medium border ${
            status.type === 'success'
              ? 'bg-green-100 text-green-800 border-green-200'
              : 'bg-red-100 text-red-800 border-red-200'
          }`}
        >
          {status.text}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        {/* Profile Picture */}
        <div>
          <label className="block text-xs font-semibold uppercase text-naos-text mb-1.5">
            Profile Picture
          </label>
          <ImageUploader
            value={photoURL}
            onImageUploaded={(url) => setPhotoURL(url)}
            label="Upload Profile Picture from Gallery"
            compact
          />
        </div>

        {/* Username */}
        <div>
          <label htmlFor="settings-username" className="block text-xs font-semibold uppercase text-naos-text mb-1">
            Username <span className="text-red-500">*</span>
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-naos-text/60 font-semibold text-sm">
              @
            </span>
            <input
              id="settings-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              placeholder="username"
              className="w-full border border-naos-gray rounded-md pl-7 pr-3 py-2 text-sm text-naos-dark focus:outline-none focus:ring-2 focus:ring-naos-green focus:border-transparent transition"
            />
          </div>
          <p className="mt-1 text-[11px] text-naos-text/60">
            3–20 characters: lowercase letters, numbers, and underscores.
          </p>
        </div>

        {/* Full Name */}
        <div>
          <label htmlFor="settings-name" className="block text-xs font-semibold uppercase text-naos-text mb-1">
            Full Name <span className="text-red-500">*</span>
          </label>
          <input
            id="settings-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="w-full border border-naos-gray rounded-md px-3 py-2 text-sm text-naos-dark focus:outline-none focus:ring-2 focus:ring-naos-green focus:border-transparent transition"
          />
        </div>

        {/* Phone & Dept */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="settings-phone" className="block text-xs font-semibold uppercase text-naos-text mb-1">
              Phone Number
            </label>
            <input
              id="settings-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full border border-naos-gray rounded-md px-3 py-2 text-sm text-naos-dark focus:outline-none focus:ring-2 focus:ring-naos-green focus:border-transparent transition"
            />
          </div>
          <div>
            <label htmlFor="settings-dept" className="block text-xs font-semibold uppercase text-naos-text mb-1">
              Department
            </label>
            <input
              id="settings-dept"
              type="text"
              value={dept}
              onChange={(e) => setDept(e.target.value)}
              className="w-full border border-naos-gray rounded-md px-3 py-2 text-sm text-naos-dark focus:outline-none focus:ring-2 focus:ring-naos-green focus:border-transparent transition"
            />
          </div>
        </div>

        <div className="pt-2 flex items-center justify-end gap-3">
          {!standalone && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-naos-gray px-4 py-2 text-xs font-semibold text-naos-dark hover:bg-naos-gray/20 transition cursor-pointer"
            >
              Close
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-md bg-naos-green px-6 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-naos-dark disabled:opacity-50 cursor-pointer"
          >
            {saving ? (
              <>
                <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                Saving…
              </>
            ) : (
              'Save Changes'
            )}
          </button>
        </div>
      </form>
    </div>
  );

  if (standalone) {
    return (
      <section className="py-12 bg-naos-gray/30 min-h-[calc(100vh-16rem)] flex justify-center px-4">
        {formContent}
      </section>
    );
  }

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Profile Settings"
    >
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg">
        {formContent}
      </div>
    </div>
  );
}
