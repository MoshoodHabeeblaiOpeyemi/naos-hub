import { useState, useRef, useEffect } from 'react';

/**
 * ImageUploader - Universal reusable component for picking an image from device gallery/files
 * and automatically uploading it to ImgBB.
 * Calls `onImageUploaded(url, fileName)` as soon as the upload finishes (or `('')` when cleared).
 */
export default function ImageUploader({
  onImageUploaded,
  initialImage = '',
  value,
  label = 'Choose Photo from Gallery',
  dark = false,
  compact = false,
}) {
  const [displayImage, setDisplayImage] = useState(value ?? initialImage);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState('');
  const [uploadedSuccess, setUploadedSuccess] = useState(false);
  const fileInputRef = useRef(null);

  // Sync external controlled `value` reset (e.g. when parent form clears)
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

  const uploadFile = async (selectedFile) => {
    if (!selectedFile) return;

    if (!selectedFile.type.startsWith('image/')) {
      setError('Please select a valid image file (PNG, JPG, WebP, GIF).');
      return;
    }

    if (selectedFile.size > 10 * 1024 * 1024) {
      setError('Image must be smaller than 10 MB.');
      return;
    }

    const imgbbApiKey = import.meta.env.VITE_IMGBB_API_KEY;
    if (!imgbbApiKey) {
      setError('Image hosting key is missing (VITE_IMGBB_API_KEY).');
      return;
    }

    // Show immediate local preview while uploading
    const previewReader = new FileReader();
    previewReader.readAsDataURL(selectedFile);
    previewReader.onload = () => {
      if (typeof previewReader.result === 'string') {
        setDisplayImage(previewReader.result);
      }
    };

    setIsUploading(true);
    setError('');
    setUploadedSuccess(false);

    try {
      const base64String = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(selectedFile);
        reader.onload = () => {
          const dataUrl = reader.result;
          const base64 =
            typeof dataUrl === 'string' && dataUrl.includes(',')
              ? dataUrl.split(',')[1]
              : dataUrl;
          resolve(base64);
        };
        reader.onerror = (err) => reject(err);
      });

      const formData = new FormData();
      formData.append('image', base64String);

      const response = await fetch(
        'https://api.imgbb.com/1/upload?key=' + encodeURIComponent(imgbbApiKey),
        { method: 'POST', body: formData }
      );

      const data = await response.json();

      if (!response.ok || !data?.success || !data?.data?.url) {
        const reason =
          typeof data?.error === 'string' ? data.error : data?.error?.message;
        throw new Error(reason || 'ImgBB upload failed');
      }

      const hostedUrl = data.data.url;
      setDisplayImage(hostedUrl);
      setUploadedSuccess(true);
      if (onImageUploaded) {
        await onImageUploaded(hostedUrl, selectedFile.name);
      }
    } catch (err) {
      console.error('Image upload error:', err);
      setError(err instanceof Error ? err.message : 'Failed to upload image');
      setDisplayImage(value ?? initialImage ?? '');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleFileChange = (e) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) uploadFile(selectedFile);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) uploadFile(droppedFile);
  };

  const handleRemove = () => {
    setDisplayImage('');
    setUploadedSuccess(false);
    setError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (onImageUploaded) onImageUploaded('', '');
  };

  return (
    <div className="space-y-2.5">
      {/* Preview with Remove/Change overlay */}
      {displayImage && (
        <div className="relative inline-block w-full rounded-lg overflow-hidden border border-naos-gray/40 bg-black/5">
          <img
            src={displayImage}
            alt="Selected preview"
            className={`w-full object-cover ${compact ? 'h-36' : 'h-44'}`}
          />
          {isUploading && (
            <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center gap-2 text-white text-xs font-semibold">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-white border-t-transparent" />
              <span>Uploading image...</span>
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

      {/* Clickable gallery/file picker */}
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
            <span className="text-xs font-semibold">Uploading photo...</span>
          </>
        ) : (
          <>
            <svg
              className={`h-5 w-5 shrink-0 ${dark ? 'text-naos-gold' : 'text-naos-green'}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
              />
            </svg>
            <div className="text-left">
              <span className="block text-xs font-semibold">
                {displayImage ? 'Change Photo from Gallery' : label}
              </span>
              {!compact && (
                <span className={`block text-[10px] ${dark ? 'text-white/70' : 'text-naos-text/60'}`}>
                  Tap to choose from phone gallery or drag & drop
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
          Photo uploaded and attached!
        </p>
      )}
    </div>
  );
}
