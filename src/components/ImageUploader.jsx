import { useState, useRef } from 'react';

/**
 * ImageUploader - Reusable component for uploading images to ImgBB
 * Accepts an image file, converts to base64, and POSTs to ImgBB API
 * Returns the image URL via onImageUploaded callback
 */
export default function ImageUploader({ onImageUploaded, initialImage = '' }) {
  const [file, setFile] = useState(null);
  const [displayImage, setDisplayImage] = useState(initialImage);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState('');
  const [uploadedSuccess, setUploadedSuccess] = useState(false);
  const fileInputRef = useRef(null);

  const selectFile = (selectedFile) => {
    if (!selectedFile) return;
    if (!selectedFile.type.startsWith('image/')) {
      setError('Please select a valid image file.');
      return;
    }
    setFile(selectedFile);
    setUploadedSuccess(false);
    const reader = new FileReader();
    reader.readAsDataURL(selectedFile);
    reader.onload = () => {
      setDisplayImage(reader.result);
    };
    setError('');
  };

  const handleFileChange = (e) => {
    selectFile(e.target.files?.[0]);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    selectFile(e.dataTransfer.files?.[0]);
  };

  const uploadImage = async () => {
    if (!file) {
      setError('Please select an image first.');
      return;
    }

    const imgbbApiKey = import.meta.env.VITE_IMGBB_API_KEY;
    if (!imgbbApiKey) {
      setError('Image hosting key is missing (VITE_IMGBB_API_KEY).');
      return;
    }

    setIsUploading(true);
    setError('');
    setUploadedSuccess(false);

    try {
      const base64String = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => {
          const dataUrl = reader.result;
          const base64 = typeof dataUrl === 'string' && dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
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

      if (onImageUploaded) {
        await onImageUploaded(data.data.url, file.name);
      }
      setDisplayImage(data.data.url);
      setFile(null);
      setUploadedSuccess(true);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (err) {
      console.error('Image upload error:', err);
      setError(err instanceof Error ? err.message : 'Failed to upload image');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Image preview */}
      {displayImage && (
        <img
          src={displayImage}
          alt="Preview"
          className="max-w-full rounded-md h-40 object-cover border border-naos-gray/40"
        />
      )}

      {/* Clickable + draggable file input */}
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
        className="block border-2 border-dashed border-naos-gray rounded-md p-5 cursor-pointer hover:border-naos-green transition-colors text-center bg-naos-gray/20"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />
        <div className="flex flex-col items-center gap-2">
          <svg
            className="h-7 w-7 text-naos-green"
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
          <span className="text-sm font-medium text-naos-dark">
            {file ? file.name : 'Click to select or drag an image'}
          </span>
          <span className="text-xs text-naos-text/60">PNG, JPG, WebP</span>
        </div>
      </label>

      {/* Error message */}
      {error && (
        <p className="text-sm text-red-600">{error}</p>
      )}

      {/* Upload button */}
      {file && (
        <button
          type="button"
          onClick={uploadImage}
          disabled={isUploading}
          className="mt-2 rounded-md bg-naos-green px-4 py-2 text-sm font-bold text-white transition hover:bg-naos-dark shadow-xs disabled:opacity-50 cursor-pointer"
        >
          {isUploading ? 'Uploading...' : 'Upload Image'}
        </button>
      )}

      {/* Success message */}
      {uploadedSuccess && !file && (
        <p className="text-sm font-medium text-naos-green">Image uploaded successfully!</p>
      )}
    </div>
  );
}
