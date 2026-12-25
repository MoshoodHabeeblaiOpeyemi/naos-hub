import { useState, useEffect } from 'react';
import { auth, db } from '../firebase';
import { updateProfile, deleteUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  query,
  updateDoc,
  setDoc,
  where,
  deleteDoc,
  deleteField,
} from 'firebase/firestore';
import ImageUploader from './ImageUploader.jsx';
import ConfirmModal from './ConfirmModal.jsx';

// ── Social URL normaliser & validator ─────────────────────────────────────────
// Accepts a full URL, domain/path, or bare @handle; returns { ok, url, error }.
function normalizeSocial(platform, raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { ok: true, url: '' };

  if (/\s/.test(trimmed) && platform !== 'whatsapp') {
    return { ok: false, url: '', error: 'Enter a handle or URL without spaces.' };
  }

  // Full URL provided
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (!parsed.hostname || !parsed.hostname.includes('.')) {
        return { ok: false, url: '', error: 'Enter a valid URL.' };
      }
      return { ok: true, url: parsed.toString() };
    } catch {
      return { ok: false, url: '', error: 'Enter a valid URL.' };
    }
  }

  // Domain provided without protocol (e.g. instagram.com/handle or wa.me/234...)
  const domainPrefixes = {
    instagram: /^(www\.)?instagram\.com\//i,
    x: /^(www\.)?(x|twitter)\.com\//i,
    linkedin: /^(www\.)?linkedin\.com\//i,
    whatsapp: /^(www\.)?(wa\.me|api\.whatsapp\.com)\//i,
  };
  if (domainPrefixes[platform]?.test(trimmed)) {
    try {
      const parsed = new URL('https://' + trimmed);
      return { ok: true, url: parsed.toString() };
    } catch {
      return { ok: false, url: '', error: 'Enter a valid URL.' };
    }
  }

  // WhatsApp accepts a phone number (e.g. 08012345678 or +234 801 234 5678)
  if (platform === 'whatsapp') {
    let digits = trimmed.replace(/\D/g, '');
    if (digits.length === 11 && digits.startsWith('0')) {
      digits = '234' + digits.slice(1);
    }
    if (digits.length < 10 || digits.length > 15) {
      return {
        ok: false,
        url: '',
        error: 'Enter a valid WhatsApp number (10–15 digits) or wa.me link.',
      };
    }
    return { ok: true, url: `https://wa.me/${digits}` };
  }

  // Bare handle for Instagram, X, LinkedIn
  const handle = trimmed.replace(/^@+/, '').replace(/\/+$/, '');
  if (!handle || !/^[a-zA-Z0-9._-]+$/.test(handle)) {
    return {
      ok: false,
      url: '',
      error: 'Enter a valid @username or full profile URL.',
    };
  }

  const bases = {
    instagram: 'https://instagram.com/',
    x: 'https://x.com/',
    linkedin: 'https://linkedin.com/in/',
  };
  return { ok: true, url: bases[platform] + handle };
}

// ── Phone digit validator ─────────────────────────────────────────────────────
function validatePhone(raw) {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return { ok: true, digits: '' };
  if (digits.length < 10 || digits.length > 15) {
    return { ok: false, digits, error: 'Phone number must be 10–15 digits.' };
  }
  return { ok: true, digits };
}

const INPUT_BASE =
  'w-full border border-naos-gray rounded-md px-3 py-2 text-sm text-naos-dark focus:outline-none focus:ring-2 focus:ring-naos-green focus:border-transparent transition';
const INPUT_ERR =
  'w-full border border-red-400 rounded-md px-3 py-2 text-sm text-naos-dark focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent transition';

// Defined at module scope so React never remounts inputs on keystroke
function SocialField({ id, label, icon, value, onChange, placeholder, error }) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold uppercase text-naos-text mb-1">
        {label}
      </label>
      <div className="relative">
        <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-naos-text/50">
          {icon}
        </span>
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`${error ? INPUT_ERR : INPUT_BASE} pl-9`}
        />
      </div>
      {error && <p className="mt-1 text-[11px] text-red-600">{error}</p>}
    </div>
  );
}

export default function Settings({
  isOpen = true,
  onClose,
  userProfile,
  onProfileUpdated,
  standalone = false,
}) {
  const uid = auth?.currentUser?.uid;

  const [name, setName]           = useState(userProfile?.name || '');
  const [username, setUsername]   = useState(userProfile?.username || '');
  const [photoURL, setPhotoURL]   = useState(userProfile?.photoURL || '');
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [phone, setPhone]         = useState(userProfile?.phone || '');
  const [dept, setDept]           = useState(userProfile?.dept || '');
  const [bio, setBio]             = useState(userProfile?.bio || '');

  const [instagram, setInstagram] = useState(userProfile?.socials?.instagram || '');
  const [xHandle, setXHandle]     = useState(userProfile?.socials?.x || '');
  const [linkedin, setLinkedin]   = useState(userProfile?.socials?.linkedin || '');
  const [waLink, setWaLink]       = useState(userProfile?.socials?.whatsapp || '');

  const [saving, setSaving]             = useState(false);
  const [status, setStatus]             = useState(null);
  const [nameErr, setNameErr]           = useState('');
  const [usernameErr, setUsernameErr]   = useState('');
  const [phoneErr, setPhoneErr]         = useState('');
  const [socialErrors, setSocialErrors] = useState({});

  // Delete account state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting]                   = useState(false);

  // Sync when profile or modal open state changes
  useEffect(() => {
    if (!userProfile) return;
    setName(userProfile.name || '');
    setUsername(userProfile.username || '');
    setPhotoURL(userProfile.photoURL || '');
    setAvatarFailed(false);
    setPhone(userProfile.phone || '');
    setDept(userProfile.dept || '');
    setBio(userProfile.bio || '');
    setInstagram(userProfile.socials?.instagram || '');
    setXHandle(userProfile.socials?.x || '');
    setLinkedin(userProfile.socials?.linkedin || '');
    setWaLink(userProfile.socials?.whatsapp || '');
    setStatus(null);
    setNameErr('');
    setUsernameErr('');
    setPhoneErr('');
    setSocialErrors({});
  }, [userProfile, isOpen]);

  // ESC key dismiss
  useEffect(() => {
    if (standalone || !isOpen) return;
    const handler = (e) => {
      if (e.key === 'Escape' && onClose) onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen, onClose, standalone]);

  if (!standalone && !isOpen) return null;

  // ── Save profile ────────────────────────────────────────────────────────
  const handleSave = async (e) => {
    e.preventDefault();
    setStatus(null);
    setNameErr('');
    setUsernameErr('');
    setPhoneErr('');
    setSocialErrors({});

    if (!db || !uid) {
      setStatus({ type: 'error', text: 'Please sign in to save settings.' });
      return;
    }

    let hasError = false;
    const cleanName     = name.trim();
    const cleanUsername = username.trim().toLowerCase().replace(/^@+/, '');

    if (!cleanName) {
      setNameErr('Full Name is required.');
      hasError = true;
    }

    if (cleanUsername && !/^[a-z0-9_]{3,20}$/.test(cleanUsername)) {
      setUsernameErr('Username must be 3–20 chars: lowercase letters, numbers, underscores.');
      hasError = true;
    }

    const phoneCheck = validatePhone(phone);
    if (!phoneCheck.ok) {
      setPhoneErr(phoneCheck.error);
      hasError = true;
    }

    const igRes = normalizeSocial('instagram', instagram);
    const xRes  = normalizeSocial('x', xHandle);
    const liRes = normalizeSocial('linkedin', linkedin);
    const waRes = normalizeSocial('whatsapp', waLink);

    const nextSocialErrs = {};
    if (!igRes.ok) { nextSocialErrs.instagram = igRes.error; hasError = true; }
    if (!xRes.ok)  { nextSocialErrs.x         = xRes.error;  hasError = true; }
    if (!liRes.ok) { nextSocialErrs.linkedin  = liRes.error; hasError = true; }
    if (!waRes.ok) { nextSocialErrs.whatsapp  = waRes.error; hasError = true; }
    if (Object.keys(nextSocialErrs).length > 0) setSocialErrors(nextSocialErrs);

    if (hasError) {
      setStatus({ type: 'error', text: 'Please fix the highlighted fields before saving.' });
      return;
    }

    setSaving(true);
    try {
      if (cleanUsername && cleanUsername !== (userProfile?.username || '').toLowerCase()) {
        const snap = await getDocs(
          query(collection(db, 'users'), where('username', '==', cleanUsername))
        );
        if (snap.docs.some((d) => d.id !== uid)) {
          setUsernameErr(`@${cleanUsername} is already taken.`);
          setStatus({ type: 'error', text: `@${cleanUsername} is already taken.` });
          setSaving(false);
          return;
        }
      }

      const socialsMap = {};
      if (igRes.url) socialsMap.instagram = igRes.url;
      if (xRes.url)  socialsMap.x         = xRes.url;
      if (liRes.url) socialsMap.linkedin  = liRes.url;
      if (waRes.url) socialsMap.whatsapp  = waRes.url;

      const nowIso = new Date().toISOString();

      // 1. Public-safe profile updates on users/{uid} (never store phone publicly)
      const publicUpdates = {
        name:      cleanName,
        username:  cleanUsername || null,
        photoURL:  photoURL.trim() || null,
        dept:      dept.trim() || null,
        bio:       bio.trim() || null,
        socials:   Object.keys(socialsMap).length > 0 ? socialsMap : null,
        phone:     deleteField(),
        updatedAt: nowIso,
      };

      // 2. Private contact updates on users_private/{uid} (verified-members-only read)
      const privateUpdates = {
        phone:     phoneCheck.digits || null,
        updatedAt: nowIso,
      };

      await Promise.all([
        updateDoc(doc(db, 'users', uid), publicUpdates),
        setDoc(doc(db, 'users_private', uid), privateUpdates, { merge: true }),
      ]);

      // Sync normalized URLs back into local inputs
      setInstagram(igRes.url);
      setXHandle(xRes.url);
      setLinkedin(liRes.url);
      setWaLink(waRes.url);
      setPhone(phoneCheck.digits);

      if (auth?.currentUser) {
        try {
          await updateProfile(auth.currentUser, {
            displayName: cleanName,
            photoURL: photoURL.trim() || null,
          });
        } catch (authErr) {
          console.warn('[Settings] updateProfile non-fatal:', authErr.message);
        }
      }

      if (onProfileUpdated) {
        onProfileUpdated({
          name: cleanName,
          username: cleanUsername || null,
          photoURL: photoURL.trim() || null,
          dept: dept.trim() || null,
          bio: bio.trim() || null,
          socials: Object.keys(socialsMap).length > 0 ? socialsMap : null,
          phone: phoneCheck.digits || '',
          updatedAt: nowIso,
        });
      }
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
      if (db) {
        await Promise.all([
          deleteDoc(doc(db, 'users', uid)),
          deleteDoc(doc(db, 'users_private', uid)).catch(() => {}),
        ]);
      }
      await deleteUser(auth.currentUser);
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

  const formContent = (
    <div className="bg-white rounded-xl p-6 sm:p-8 max-w-lg w-full shadow-2xl border border-naos-gray/30 relative max-h-[90vh] overflow-y-auto">
      {/* Close button */}
      {!standalone && onClose && (
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 p-1 rounded-md transition cursor-pointer"
          aria-label="Close"
        >
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      )}

      {/* Header */}
      <div className="flex items-center gap-4 mb-6 pb-4 border-b border-naos-gray/30">
        {photoURL && !avatarFailed ? (
          <img
            src={photoURL}
            alt={name || 'Profile'}
            className="h-16 w-16 rounded-full object-cover border-2 border-naos-green shadow-xs shrink-0"
            onError={() => setAvatarFailed(true)}
          />
        ) : (
          <div className="h-16 w-16 rounded-full bg-naos-green text-naos-gold flex items-center justify-center font-bold text-2xl shrink-0">
            {(name || username || 'M').charAt(0).toUpperCase()}
          </div>
        )}
        <div>
          <h2 className="text-xl font-bold text-naos-dark">Profile Settings</h2>
          <p className="text-xs text-naos-text/70">Update your picture, links, and contact details.</p>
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

      <form onSubmit={handleSave} className="space-y-5" noValidate>
        {/* Profile picture */}
        <div>
          <label className="block text-xs font-semibold uppercase text-naos-text mb-1.5">
            Profile Picture
          </label>
          <ImageUploader
            value={photoURL}
            onImageUploaded={(url) => {
              setPhotoURL(url);
              setAvatarFailed(false);
            }}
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
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-naos-text/60 font-semibold text-sm">
              @
            </span>
            <input
              id="s-username"
              type="text"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setUsernameErr('');
              }}
              placeholder="yourhandle"
              className={`${usernameErr ? INPUT_ERR : INPUT_BASE} pl-7`}
            />
          </div>
          {usernameErr ? (
            <p className="mt-1 text-[11px] text-red-600">{usernameErr}</p>
          ) : (
            <p className="mt-1 text-[11px] text-naos-text/60">
              3–20 chars · lowercase letters, numbers, underscores.
            </p>
          )}
        </div>

        {/* Full Name */}
        <div>
          <label htmlFor="s-name" className="block text-xs font-semibold uppercase text-naos-text mb-1">
            Full Name <span className="text-red-500">*</span>
          </label>
          <input
            id="s-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setNameErr('');
            }}
            required
            className={nameErr ? INPUT_ERR : INPUT_BASE}
          />
          {nameErr && <p className="mt-1 text-[11px] text-red-600">{nameErr}</p>}
        </div>

        {/* Bio */}
        <div>
          <label htmlFor="s-bio" className="block text-xs font-semibold uppercase text-naos-text mb-1">
            Bio
          </label>
          <textarea
            id="s-bio"
            rows="3"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={200}
            placeholder="A short description about yourself…"
            className={`${INPUT_BASE} resize-none`}
          />
          <p className="mt-0.5 text-[11px] text-naos-text/50 text-right">{bio.length}/200</p>
        </div>

        {/* Phone & Dept */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="s-phone" className="block text-xs font-semibold uppercase text-naos-text mb-1">
              Phone Number
              <span className="ml-1 text-naos-text/40 font-normal lowercase">(verified members only)</span>
            </label>
            <input
              id="s-phone"
              type="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setPhoneErr('');
              }}
              placeholder="e.g. 08012345678"
              className={phoneErr ? INPUT_ERR : INPUT_BASE}
            />
            {phoneErr && <p className="mt-1 text-[11px] text-red-600">{phoneErr}</p>}
          </div>
          <div>
            <label htmlFor="s-dept" className="block text-xs font-semibold uppercase text-naos-text mb-1">
              Department
            </label>
            <input
              id="s-dept"
              type="text"
              value={dept}
              onChange={(e) => setDept(e.target.value)}
              className={INPUT_BASE}
            />
          </div>
        </div>

        {/* Social Links */}
        <div>
          <div className="text-xs font-semibold uppercase text-naos-text mb-3 flex items-center gap-2">
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"
              />
            </svg>
            Social Links <span className="text-naos-text/40 font-normal lowercase">(visible on your public profile)</span>
          </div>
          <div className="space-y-3">
            <SocialField
              id="s-whatsapp"
              label="WhatsApp"
              value={waLink}
              onChange={(val) => {
                setWaLink(val);
                setSocialErrors((prev) => ({ ...prev, whatsapp: '' }));
              }}
              error={socialErrors.whatsapp}
              placeholder="Phone number or wa.me link"
              icon={
                <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                </svg>
              }
            />
            <SocialField
              id="s-instagram"
              label="Instagram"
              value={instagram}
              onChange={(val) => {
                setInstagram(val);
                setSocialErrors((prev) => ({ ...prev, instagram: '' }));
              }}
              error={socialErrors.instagram}
              placeholder="@handle or full URL"
              icon={
                <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z" />
                </svg>
              }
            />
            <SocialField
              id="s-x"
              label="X (Twitter)"
              value={xHandle}
              onChange={(val) => {
                setXHandle(val);
                setSocialErrors((prev) => ({ ...prev, x: '' }));
              }}
              error={socialErrors.x}
              placeholder="@handle or full URL"
              icon={
                <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              }
            />
            <SocialField
              id="s-linkedin"
              label="LinkedIn"
              value={linkedin}
              onChange={(val) => {
                setLinkedin(val);
                setSocialErrors((prev) => ({ ...prev, linkedin: '' }));
              }}
              error={socialErrors.linkedin}
              placeholder="@handle or full URL"
              icon={
                <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                </svg>
              }
            />
          </div>
          <p className="mt-2 text-[11px] text-naos-text/50">
            Enter a username/handle or a full URL. We&apos;ll normalise it automatically.
          </p>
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

      {/* Danger Zone */}
      <div className="mt-8 border-t border-red-200 pt-6">
        <h3 className="text-sm font-bold text-red-600 mb-1 flex items-center gap-2">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
            />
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
            <>
              <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-red-600 border-t-transparent" />
              Deleting…
            </>
          ) : (
            <>
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                />
              </svg>
              Delete My Account
            </>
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
          role="dialog"
          aria-modal="true"
          aria-label="Profile Settings"
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg">
            {formContent}
          </div>
        </div>
      )}
      <ConfirmModal
        isOpen={showDeleteConfirm}
        title="Delete Your Account"
        message="Are you sure? This will permanently delete your account. If you register again in the future, you will have to pay the registration fee again."
        confirmText="Yes, Delete My Account"
        cancelText="Cancel"
        isDestructive
        onConfirm={handleDeleteAccount}
        onCancel={() => setShowDeleteConfirm(false)}
      />
    </>
  );
}
