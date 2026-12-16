/* eslint-disable react-refresh/only-export-components */
import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export const inputClass =
  'w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500';

/** Turns an API error into { field: message }, with the rest under `general`. */
export const readErrors = (error) => {
  const data = error.response?.data;
  if (!data || typeof data !== 'object') {
    return { general: 'Could not reach the server. Please try again.' };
  }
  const errors = {};
  Object.entries(data).forEach(([field, messages]) => {
    if (field === 'error') return; // the raw copy of the same messages
    const message = [].concat(messages).join(' ');
    errors[['detail', 'non_field_errors'].includes(field) ? 'general' : field] = message;
  });
  return errors;
};

export const FieldError = ({ message }) =>
  message ? <p role="alert" className="text-sm text-red-600 mt-1">{message}</p> : null;

export const PasswordFields = ({ form, errors, onChange }) => {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {[['password', 'Password'], ['password_confirm', 'Repeat password']].map(([name, label]) => (
          <div key={name}>
            <label htmlFor={`user-${name}`} className="block text-sm font-medium text-gray-700 mb-1">
              {label} <span className="text-red-500">*</span>
            </label>
            <input
              id={`user-${name}`}
              name={name}
              type={visible ? 'text' : 'password'}
              value={form[name]}
              onChange={onChange}
              required
              autoComplete="new-password"
              className={inputClass}
            />
          </div>
        ))}
      </div>
      <FieldError message={errors.password || errors.password_confirm} />
      <div className="flex justify-end mt-1">
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 whitespace-nowrap"
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          {visible ? 'Hide' : 'Show'}
        </button>
      </div>
    </div>
  );
};
