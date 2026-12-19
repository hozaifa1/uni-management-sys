import { useState } from 'react';
import { Link } from 'react-router-dom';
import { X, UserCog } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '../../utils/roles';
import { FieldError, PasswordFields, inputClass, readErrors } from './userForm';
import Select from '../common/Select';

const TEXT_FIELDS = [
  { name: 'first_name', label: 'First name' },
  { name: 'last_name', label: 'Last name' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'phone_number', label: 'Phone number' },
];

/** Create a login, or edit the one passed as `account`. */
const UserModal = ({ account = null, isSelf = false, onClose, onSuccess }) => {
  const [form, setForm] = useState({
    username: account?.username || '',
    role: account?.role || '',
    first_name: account?.first_name || '',
    last_name: account?.last_name || '',
    email: account?.email || '',
    phone_number: account?.phone_number || '',
    password: '',
    password_confirm: '',
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const isStudentRecord = Boolean(account?.has_student_profile);
  const wantsNewStudent = form.role === 'STUDENT' && !isStudentRecord && account?.role !== 'STUDENT';

  const handleChange = ({ target: { name, value } }) => {
    setForm((previous) => ({ ...previous, [name]: value }));
    setErrors((previous) => ({ ...previous, [name]: undefined, general: undefined }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (wantsNewStudent) return;
    setSaving(true);
    try {
      if (account) {
        const details = { ...form };
        delete details.password;
        delete details.password_confirm;
        await api.patch(`/accounts/users/${account.id}/`, details);
        toast.success('User updated');
      } else {
        await api.post('/accounts/users/', form);
        toast.success(`User "${form.username}" created`);
      }
      onSuccess();
    } catch (error) {
      setErrors(readErrors(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <form
        onSubmit={handleSubmit}
        autoComplete="off"
        className="bg-white rounded-xl shadow-2xl max-w-lg w-full max-h-full flex flex-col"
      >
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-100 rounded-lg">
              <UserCog className="w-5 h-5 text-blue-600" />
            </div>
            <h2 className="text-xl font-bold text-gray-900">{account ? 'Edit User' : 'Add User'}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 hover:bg-gray-100 rounded-lg">
            <X className="w-5 h-5 text-gray-600" />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">
          {errors.general && (
            <p role="alert" className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {errors.general}
            </p>
          )}

          <div>
            <label htmlFor="user-role" className="block text-sm font-medium text-gray-700 mb-1">
              Role <span className="text-red-500">*</span>
            </label>
            <Select
              id="user-role"
              name="role"
              value={form.role}
              onChange={handleChange}
              disabled={isSelf || isStudentRecord}
              required
              className={`${inputClass} disabled:bg-gray-100`}
            >
              <option value="">Choose a role</option>
              {Object.entries(ROLE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
            <p className="text-xs text-gray-500 mt-1">
              {isSelf && 'You cannot change your own role.'}
              {isStudentRecord && 'This login belongs to a student record, so its role is fixed.'}
              {!isSelf && !isStudentRecord && ROLE_DESCRIPTIONS[form.role]}
            </p>
            <FieldError message={errors.role} />
          </div>

          {wantsNewStudent ? (
            <div className="p-4 text-sm text-blue-900 bg-blue-50 border border-blue-200 rounded-lg space-y-3">
              <p>
                A student needs a full student record (course, intake, fees). Add them on the
                Students page. The College ID and password you enter there become their login.
              </p>
              <Link
                to="/students?add=1"
                className="inline-block px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                Go to Add Student
              </Link>
            </div>
          ) : (
            <>
              <div>
                <label htmlFor="user-username" className="block text-sm font-medium text-gray-700 mb-1">
                  Login ID <span className="text-red-500">*</span>
                </label>
                <input
                  id="user-username"
                  name="username"
                  value={form.username}
                  onChange={handleChange}
                  required
                  autoComplete="off"
                  className={inputClass}
                />
                <p className="text-xs text-gray-500 mt-1">They type this on the sign-in page. No spaces.</p>
                <FieldError message={errors.username} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {TEXT_FIELDS.map(({ name, label, type = 'text' }) => (
                  <div key={name}>
                    <label htmlFor={`user-${name}`} className="block text-sm font-medium text-gray-700 mb-1">
                      {label}
                    </label>
                    <input
                      id={`user-${name}`}
                      name={name}
                      type={type}
                      value={form[name]}
                      onChange={handleChange}
                      autoComplete="off"
                      className={inputClass}
                    />
                    <FieldError message={errors[name]} />
                  </div>
                ))}
              </div>

              {!account && <PasswordFields form={form} errors={errors} onChange={handleChange} />}
            </>
          )}
        </div>

        <div className="flex justify-end gap-3 p-6 border-t border-gray-200">
          <button type="button" onClick={onClose} className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50">
            Cancel
          </button>
          {!wantsNewStudent && (
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-gradient-to-r from-blue-600 to-purple-600 text-white rounded-lg hover:from-blue-700 hover:to-purple-700 disabled:opacity-50"
            >
              {saving ? 'Saving…' : account ? 'Save Changes' : 'Create User'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
};

export default UserModal;
