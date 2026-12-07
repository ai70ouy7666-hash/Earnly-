import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bot,
  Camera,
  ChevronRight,
  Image as ImageIcon,
  Pencil,
  Settings,
  ShieldCheck,
  User as UserIcon,
  Wallet,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { EarnlyUser } from '../types';
import { UserAvatarDisplay } from './BrandMark';

interface ProfileScreenProps {
  user: EarnlyUser;
  onUserUpdated: () => Promise<void>;
  onOpenWithdraw: () => void;
  onOpenAccountDetails: () => void;
  onOpenSecuritySettings: () => void;
  onOpenPrivacyMemory: () => void;
}

export function ProfileScreen({
  user,
  onUserUpdated,
  onOpenWithdraw,
  onOpenAccountDetails,
  onOpenSecuritySettings,
  onOpenPrivacyMemory,
}: ProfileScreenProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(user.fullName);
  const [showAiAvatarModal, setShowAiAvatarModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  async function handleSaveName(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName: nameDraft }),
      });
      await onUserUpdated();
      setEditingName(false);
      setFeedback({ type: 'ok', text: 'Name updated in your profile.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to update name.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setFeedback({ type: 'err', text: 'Please select a PNG, JPEG, or WebP image.' });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setFeedback({ type: 'err', text: 'Image must be smaller than 2 MB.' });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });
      await apiFetch('/api/profile/avatar', {
        method: 'POST',
        body: JSON.stringify({ imageDataUrl: dataUrl }),
      });
      await onUserUpdated();
      setFeedback({ type: 'ok', text: 'Profile picture uploaded and saved.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Upload failed.' });
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleSelectAiAvatar(seed: string) {
    setBusy(true);
    setFeedback(null);
    try {
      await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ avatarType: 'ai_svg', aiAvatarSeed: seed }),
      });
      await onUserUpdated();
      setShowAiAvatarModal(false);
      setFeedback({ type: 'ok', text: 'Stylized vector avatar saved.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to save avatar.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveAvatar() {
    setBusy(true);
    setFeedback(null);
    try {
      await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ avatarType: 'none' }),
      });
      await onUserUpdated();
      setShowAiAvatarModal(false);
      setFeedback({ type: 'ok', text: 'Avatar cleared. Using default initials.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to clear avatar.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="px-4 pt-3 pb-6 space-y-4">
      {/* Header matching reference */}
      <header className="flex items-center justify-between min-h-[48px]">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-[#FDF0F2] text-[#DC1D2D] flex items-center justify-center">
            <UserIcon className="w-5 h-5 fill-[#DC1D2D]" />
          </span>
          <h1 className="font-display font-bold text-[22px] text-[#1A181B]">Profile</h1>
        </div>
        <button
          type="button"
          onClick={onOpenPrivacyMemory}
          aria-label="Open privacy, user memory, and support settings"
          className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[#1A181B] hover:bg-[#FDF0F2] transition-colors"
        >
          <Settings className="w-6 h-6" />
        </button>
      </header>

      {feedback && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534]'
              : 'bg-[#FFF1F2] border border-[#FECDD3] text-[#9F1239]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* User Identity Row matching reference */}
      <section className="flex items-center gap-4 pt-1">
        <div className="relative shrink-0">
          <UserAvatarDisplay
            fullName={user.fullName}
            avatarType={user.avatarType}
            avatarUrl={user.avatarUrl}
            aiAvatarSeed={user.aiAvatarSeed}
            size={88}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Upload profile picture"
            className="absolute -bottom-0.5 -right-0.5 w-8 h-8 rounded-full bg-[#1A181B] text-white border-2 border-white flex items-center justify-center shadow-sm"
          >
            <Camera className="w-3.5 h-3.5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileSelected}
            className="hidden"
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="font-display font-bold text-[19px] text-[#1A181B] truncate">
            {user.fullName}
          </div>
          <div className="text-xs text-[#6B6469] font-mono mt-0.5">
            ID: {user.publicId}
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs font-semibold">
            <span
              className={`px-2.5 py-0.5 rounded-full ${
                user.emailVerified
                  ? 'bg-[#F0FDF4] text-[#166534]'
                  : 'bg-[#FDF0F2] text-[#DC1D2D]'
              }`}
            >
              {user.emailVerified ? '★ Verified Account' : 'Email Unverified'}
            </span>
          </div>
        </div>
      </section>

      {/* Inline Change Name Editor */}
      {editingName && (
        <form
          onSubmit={handleSaveName}
          className="bg-white rounded-[20px] border border-[#F8D5DA] p-3.5 space-y-2.5"
        >
          <label htmlFor="profile-name-input" className="block text-xs font-semibold text-[#4A4448]">
            Update Full Name
          </label>
          <input
            id="profile-name-input"
            type="text"
            required
            minLength={2}
            maxLength={80}
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E7DDE0] text-sm text-[#1A181B] focus:outline-none focus:border-[#DC1D2D]"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="flex-1 min-h-[42px] rounded-xl bg-[#DC1D2D] text-white text-xs font-semibold"
            >
              {busy ? 'Saving...' : 'Save Name'}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingName(false);
                setNameDraft(user.fullName);
              }}
              className="min-h-[42px] px-4 rounded-xl border border-[#E7DDE0] text-xs font-semibold text-[#4A4448]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Action Buttons Stack matching reference */}
      <section className="space-y-2.5">
        <button
          type="button"
          onClick={() => {
            setNameDraft(user.fullName);
            setEditingName((v) => !v);
          }}
          className="w-full min-h-[46px] rounded-[16px] bg-white border border-[#EAE0E2] shadow-xs flex items-center justify-center gap-2 text-sm font-semibold text-[#1A181B] hover:border-[#F5BCC3] transition-colors"
        >
          <Pencil className="w-4 h-4 text-[#4A4448]" />
          <span>Change Name</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
          className="w-full min-h-[48px] rounded-[16px] bg-[#FCE7EA] hover:bg-[#FAD7DC] border border-[#F6C8CF] flex items-center justify-center gap-2 text-sm font-semibold text-[#1A181B] transition-colors"
        >
          <ImageIcon className="w-4 h-4 text-[#DC1D2D]" />
          <span>Upload Profile Picture</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => setShowAiAvatarModal((s) => !s)}
          className="w-full min-h-[48px] rounded-[16px] bg-[#F1EFF0] hover:bg-[#E7E4E6] flex items-center justify-center gap-2 text-sm font-semibold text-[#1A181B] transition-colors"
        >
          <Bot className="w-4 h-4 text-[#4A4448]" />
          <span>Use AI Avatar (Optional)</span>
        </button>
      </section>

      {showAiAvatarModal && (
        <div className="bg-white rounded-[20px] border border-[#EFE4E6] p-4 space-y-3">
          <div className="text-xs font-bold text-[#1A181B]">Optional Avatar Studio</div>
          <p className="text-[11px] text-[#6B6469]">
            You can use EARNLY without uploading a personal photo. Generative AI image synthesis is{' '}
            <strong>NOT CONFIGURED</strong> (requires a paid API key); choose an instant stylized
            vector avatar or keep initials.
          </p>
          <div className="flex items-center gap-2.5">
            {['style-a', 'style-b', 'style-c'].map((seed) => (
              <button
                key={seed}
                type="button"
                onClick={() => handleSelectAiAvatar(seed)}
                className="p-1.5 rounded-2xl border border-[#EAE0E2] hover:border-[#DC1D2D]"
              >
                <UserAvatarDisplay
                  fullName={user.fullName}
                  avatarType="ai_svg"
                  avatarUrl={null}
                  aiAvatarSeed={seed}
                  size={48}
                />
              </button>
            ))}
            <button
              type="button"
              onClick={handleRemoveAvatar}
              className="ml-auto min-h-[40px] px-3 rounded-xl border border-[#EAE0E2] text-xs font-semibold text-[#4A4448]"
            >
              Use Initials
            </button>
          </div>
        </div>
      )}

      {/* Navigation List Card matching reference: Withdraw, Account Details, Security Settings */}
      <section className="bg-white rounded-[22px] border border-[#EFE4E6] shadow-sm divide-y divide-[#F3EAEC] overflow-hidden">
        <button
          type="button"
          onClick={onOpenWithdraw}
          className="w-full min-h-[58px] px-4 flex items-center gap-3.5 text-left hover:bg-[#FFF9FA] transition-colors"
        >
          <span className="w-9 h-9 rounded-xl bg-[#FDF0F2] text-[#DC1D2D] flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </span>
          <span className="flex-1 font-display font-semibold text-[15px] text-[#1A181B]">
            Withdraw
          </span>
          <ChevronRight className="w-5 h-5 text-[#8C8389]" />
        </button>

        <button
          type="button"
          onClick={onOpenAccountDetails}
          className="w-full min-h-[58px] px-4 flex items-center gap-3.5 text-left hover:bg-[#FFF9FA] transition-colors"
        >
          <span className="w-9 h-9 rounded-xl bg-[#FDF0F2] text-[#DC1D2D] flex items-center justify-center shrink-0">
            <UserIcon className="w-5 h-5" />
          </span>
          <span className="flex-1 font-display font-semibold text-[15px] text-[#1A181B]">
            Account Details
          </span>
          <ChevronRight className="w-5 h-5 text-[#8C8389]" />
        </button>

        <button
          type="button"
          onClick={onOpenSecuritySettings}
          className="w-full min-h-[58px] px-4 flex items-center gap-3.5 text-left hover:bg-[#FFF9FA] transition-colors"
        >
          <span className="w-9 h-9 rounded-xl bg-[#FDF0F2] text-[#DC1D2D] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </span>
          <span className="flex-1 font-display font-semibold text-[15px] text-[#1A181B]">
            Security Settings
          </span>
          <ChevronRight className="w-5 h-5 text-[#8C8389]" />
        </button>
      </section>
    </div>
  );
}
