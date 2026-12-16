import { useState } from 'react';
import { X, KeyRound } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { PasswordFields, readErrors } from './userForm';

const ResetPasswordModal = ({ account, isSelf, onClose }) => {
  const [form, setForm] = useState({ password: '', password_confirm: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const handleChange = ({ target: { name, value } }) => {
    setForm((previous) => ({ ...previous, [name]: value }));
    setErrors({});
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.post(`/accounts/users/${account.id}/reset_password/`, form);
      toast.success(`Password changed for "${account.username}"`);
      onClose();
    } catch (error) {
      setErrors(readErrors(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <form onSubmit={handleSubmit} autoComplete="off" className="bg-white rounded-xl shadow-2xl max-w-lg w-full">
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-100 rounded-lg">
              <KeyRound className="w-5 h-5 text-amber-600" />
            </div>
            <h2 className="text-xl font-bold text-gray-900">Reset Password</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 hover:bg-gray-100 rounded-lg">
            <X className="w-5 h-5 text-gray-600" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-sm text-gray-600">
            Set a new password for <strong>{account.username}</strong>.{' '}
            {isSelf ? 'You' : 'They'} will be signed out everywhere and must sign in with the new password.
          </p>
          {errors.general && (
            <p role="alert" className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {errors.general}
            </p>
          )}
          <PasswordFields form={form} errors={errors} onChange={handleChange} />
        </div>

        <div className="flex justify-end gap-3 p-6 border-t border-gray-200">
          <button type="button" onClick={onClose} className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 bg-gradient-to-r from-blue-600 to-purple-600 text-white rounded-lg hover:from-blue-700 hover:to-purple-700 disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Set New Password'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default ResetPasswordModal;
