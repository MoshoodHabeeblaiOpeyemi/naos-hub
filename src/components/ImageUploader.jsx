import { useState, useRef, useEffect, useCallback } from 'react';
import Cropper from 'react-easy-crop';

/**
 * ImageUploader
 * Universal gallery picker → optional crop → Cloudinary upload.
 *
 * Props:
 *   onImageUploaded(url, fileName) — called after successful upload, or ('','') on remove
 *   initialImage   — uncontrolled initial URL
 *   value          — controlled URL (synced via useEffect)
 *   label          — picker button label
 *   dark           — dark colour scheme (for use inside dark backgrounds)
 *   compact        — shorter preview (h-36 vs h-44)
 *   crop           — 'none' | 'square' | 'free'  (default 'none')
 *                    'square' → enforces 1:1, used for profile pictures
 *                    'free'   → free-form crop modal, used for post images
 *                    'none'   → direct upload with no crop step (admin/gallery)
 *   maxSizeMB      — max size of the FINAL upload (after crop). default 10.
 *                    For crop paths, the pre-crop sanity cap is always 25 MB.
 */
export default function ImageUploader({
  onImageUploaded,
  initialImage = '',
  value,
  label = 'Choose Photo from Gallery',
  dark = false,
  compact = false,
  crop = 'none',
  maxSizeMB = 10,
}) {
  const [displayImage, setDisplayImage] = useState(value ?? initialImage);
  const [isUploading, setIsUploading]   = useState(false);
  const [error, setError]               = useState('');
  const [uploadedSuccess, setUploadedSuccess] = useState(false);

  // Crop modal state
  const [showCrop, setShowCrop]                   = useState(false);
  const [rawDataUrl, setRawDataUrl]               = useState('');
  const [rawFile, setRawFile]                     = useState(null);
  const [cropPoint, setCropPoint]                 = useState({ x: 0, y: 0 });
  const [zoom, setZoom]                           = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState(null);

  const fileInputRef = useRef(null);

  // Sync controlled value
  useEffect(() => {
    if (value !== undefined) {
      setDisplayImage(value || '');
      if (!value) {
        setUploadedSuccess(false);
        setError('');
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    }
  }, [value]);

  const onCropComplete = useCallback((_, areaPixels) => {
    setCroppedAreaPixels(areaPixels);
  }, []);

  // ── Upload a Blob/File to Cloudinary (unsigned preset) ────────────────────
  const uploadToCloudinary = async (fileOrBlob, fileName) => {
    const cloudName    = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
    const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

    if (!cloudName || !uploadPreset) {
      throw new Error('Image hosting is not configured. Contact the admin (missing Cloudinary env vars).');
    }

    const formData = new FormData();
    formData.append('file', fileOrBlob, fileName || 'upload.jpg');
    formData.append('upload_preset', uploadPreset);
    // No api_key, no signature — unsigned preset handles auth on Cloudinary's side

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
      { method: 'POST', body: formData }
    );

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Cloudinary upload failed (${response.status}): ${body}`);
    }

    const data = await response.json();
    if (!data?.secure_url) {
      throw new Error('Cloudinary did not return a URL. Check your upload preset.');
    }

    return data.secure_url;
  };

  // ── Crop the canvas and return a Blob ─────────────────────────────────────
  const getCroppedBlob = async (imageSrc, pixelCrop) => {
    const image = await new Promise((res, rej) => {
      const img = new Image();
      img.addEventListener('load', () => res(img));
      img.addEventListener('error', rej);
      img.src = imageSrc;
    });
    const canvas = document.createElement('canvas');
    canvas.width  = pixelCrop.width;
    canvas.height = pixelCrop.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(
      image,
      pixelCrop.x, pixelCrop.y, pixelCrop.width, pixelCrop.height,
      0, 0, pixelCrop.width, pixelCrop.height
    );
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  };

  // ── Handle file picked ────────────────────────────────────────────────────
  const handleFile = (file) => {
    if (!file) return;
    setError('');

    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file (PNG, JPG, WebP, GIF).');
      return;
    }

    if (crop === 'none') {
      // No crop path: enforce maxSizeMB on the original file directly
      if (file.size > maxSizeMB * 1024 * 1024) {
        setError(`Image must be smaller than ${maxSizeMB} MB.`);
        return;
      }
      uploadFile(file);
    } else {
      // Crop path: only apply a generous sanity cap (25 MB) here.
      // The real maxSizeMB limit is checked on the cropped blob in handleConfirmCrop.
      const SANITY_CAP_MB = 25;
      if (file.size > SANITY_CAP_MB * 1024 * 1024) {
        setError(`File is too large. Please choose an image under ${SANITY_CAP_MB} MB.`);
        return;
      }
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        setRawDataUrl(reader.result);
        setRawFile(file);
        setCropPoint({ x: 0, y: 0 });
        setZoom(1);
        setShowCrop(true);
      };
    }
  };

  const uploadFile = async (file, overrideName) => {
    setIsUploading(true);
    setUploadedSuccess(false);

    // Instant local preview while the upload is in flight
    const previewReader = new FileReader();
    previewReader.readAsDataURL(file);
    previewReader.onload = () => setDisplayImage(previewReader.result);

    try {
      const url = await uploadToCloudinary(file, overrideName || file.name || 'upload.jpg');
      setDisplayImage(url);
      setUploadedSuccess(true);
      if (onImageUploaded) await onImageUploaded(url, overrideName || file.name || 'upload.jpg');
    } catch (err) {
      console.error('Image upload error:', err);
      setError(err instanceof Error ? err.message : 'Failed to upload image');
      setDisplayImage(value ?? initialImage ?? '');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmCrop = async () => {
    if (!rawDataUrl || !croppedAreaPixels) return;
    setShowCrop(false);
    try {
      const blob = await getCroppedBlob(rawDataUrl, croppedAreaPixels);

      // Enforce the actual size limit on the cropped output, not the original
      if (blob && blob.size > maxSizeMB * 1024 * 1024) {
        setError(
          `Cropped image is still over ${maxSizeMB} MB. Try cropping a smaller area or choosing a lower-resolution photo.`
        );
        return;
      }

      await uploadFile(blob, rawFile?.name || 'cropped.jpg');
    } catch (err) {
      setError('Failed to process crop. Please try again.');
      console.error('[ImageUploader] crop error:', err);
    }
  };

  const handleRemove = () => {
    setDisplayImage('');
    setUploadedSuccess(false);
    setError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (onImageUploaded) onImageUploaded('', '');
  };

  const handleFileChange = (e) => {
    const f = e.target.files?.[0];
    if (f) handleFile(f);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (f) handleFile(f);
  };

  const aspectRatio = crop === 'square' ? 1 : 4 / 3;

  return (
    <>
      {/* ── Crop Modal ──────────────────────────────────────────────────── */}
      {showCrop && (
        <div className="fixed inset-0 z-[9999] flex flex-col bg-black/90" onClick={(e) => e.stopPropagation()}>
          <div className="relative flex-1">
            <Cropper
              image={rawDataUrl}
              crop={cropPoint}
              zoom={zoom}
              aspect={aspectRatio}
              onCropChange={setCropPoint}
              onZoomChange={setZoom}
              onCropComplete={onCropComplete}
            />
          </div>
          <div className="bg-black/80 px-4 py-4 flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <span className="text-xs text-white/60 shrink-0">Zoom</span>
              <input
                type="range" min={1} max={3} step={0.05} value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="flex-1 accent-naos-gold"
              />
            </div>
            <div className="flex gap-3 justify-center">
              <button
                type="button"
                onClick={() => { setShowCrop(false); setRawDataUrl(''); setRawFile(null); }}
                className="rounded-lg border border-white/30 px-6 py-2.5 text-sm font-semibold text-white hover:bg-white/10 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmCrop}
                className="rounded-lg bg-naos-gold px-6 py-2.5 text-sm font-bold text-naos-dark hover:bg-yellow-400 transition cursor-pointer"
              >
                {crop === 'square' ? 'Crop & Upload' : 'Apply Crop & Upload'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Main Uploader UI ─────────────────────────────────────────────── */}
      <div className="space-y-2.5">
        {displayImage && (
          <div className={`relative inline-block w-full rounded-lg overflow-hidden border border-naos-gray/40 bg-black/5 ${crop === 'square' ? 'aspect-square max-w-[160px]' : ''}`}>
            <img
              src={displayImage}
              alt="Preview"
              className={`w-full object-cover ${compact ? 'h-36' : 'h-44'} ${crop === 'square' ? 'h-full aspect-square' : ''}`}
              onError={(e) => { e.currentTarget.src = ''; e.currentTarget.style.display = 'none'; }}
            />
            {isUploading && (
              <div className="absolute inset-0 bg-black/55 flex flex-col items-center justify-center gap-2 text-white text-xs font-semibold">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-white border-t-transparent" />
                <span>Uploading…</span>
              </div>
            )}
            {!isUploading && (
              <button
                type="button"
                onClick={handleRemove}
                className="absolute top-2 right-2 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-600 transition cursor-pointer"
              >
                Remove
              </button>
            )}
          </div>
        )}

        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          className={`flex items-center justify-center gap-2.5 rounded-lg border-2 border-dashed transition cursor-pointer ${
            compact ? 'px-4 py-3' : 'px-4 py-4'
          } ${
            dark
              ? 'border-white/35 bg-white/10 text-white hover:bg-white/15 hover:border-naos-gold'
              : 'border-naos-gray bg-naos-gray/20 text-naos-dark hover:border-naos-green hover:bg-naos-green/5'
          } ${isUploading ? 'opacity-60 pointer-events-none' : ''}`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            disabled={isUploading}
            className="hidden"
          />
          {isUploading ? (
            <>
              <div className={`h-4 w-4 animate-spin rounded-full border-2 border-t-transparent ${dark ? 'border-white' : 'border-naos-green'}`} />
              <span className="text-xs font-semibold">Uploading photo…</span>
            </>
          ) : (
            <>
              <svg className={`h-5 w-5 shrink-0 ${dark ? 'text-naos-gold' : 'text-naos-green'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <div className="text-left">
                <span className="block text-xs font-semibold">
                  {displayImage ? 'Change Photo from Gallery' : label}
                </span>
                {!compact && (
                  <span className={`block text-[10px] ${dark ? 'text-white/70' : 'text-naos-text/60'}`}>
                    {crop !== 'none' ? 'You can crop after selecting · ' : ''}Tap to choose · Max {maxSizeMB} MB
                  </span>
                )}
              </div>
            </>
          )}
        </label>

        {error && (
          <p className={`text-xs font-medium ${dark ? 'text-red-200 bg-red-900/40 px-2.5 py-1.5 rounded' : 'text-red-600'}`}>
            {error}
          </p>
        )}
        {uploadedSuccess && displayImage && !isUploading && (
          <p className={`text-xs font-medium ${dark ? 'text-naos-gold' : 'text-naos-green'}`}>
            ✓ Photo uploaded and attached!
          </p>
        )}
      </div>
    </>
  );
}
